"""Cross-worker scheduler lease regression tests."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import backend.services.scheduler_lease_service as scheduler_module
from backend.database import Base, SchedulerLock
from backend.services.scheduler_lease_service import SchedulerLeaseService


@pytest.fixture()
def lease_services(monkeypatch):
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    monkeypatch.setattr(scheduler_module, "DatabaseManager", TestDatabaseManager)
    first = SchedulerLeaseService()
    first.instance_id = "worker-a"
    second = SchedulerLeaseService()
    second.instance_id = "worker-b"
    return first, second, session_factory


def test_only_one_worker_can_hold_a_live_lease(lease_services):
    first, second, _ = lease_services

    assert first.acquire("proactive-care", 60) is True
    assert second.acquire("proactive-care", 60) is False

    first.release("proactive-care")
    assert second.acquire("proactive-care", 60) is True


def test_expired_lease_can_be_stolen(lease_services):
    first, second, session_factory = lease_services

    assert first.acquire("memory-maintenance", 60) is True
    with session_factory() as db:
        row = (
            db.query(SchedulerLock)
            .filter(SchedulerLock.lock_name == "memory-maintenance")
            .one()
        )
        row.locked_until = datetime.utcnow() - timedelta(seconds=1)
        db.commit()

    assert second.acquire("memory-maintenance", 60) is True
