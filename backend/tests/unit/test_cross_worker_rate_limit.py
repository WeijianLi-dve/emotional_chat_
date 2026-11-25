"""Cross-worker login throttling uses only shared database state."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.auth import rate_limit_service as rate_limit_module
from backend.auth.rate_limit_service import AuthRateLimitService
from backend.database import Base, RateLimitBucket
from config import Config


@pytest.fixture()
def shared_rate_limit_db(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'rate-limit.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    monkeypatch.setattr(
        rate_limit_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    monkeypatch.setattr(Config, "LOGIN_RATE_LIMIT_ATTEMPTS", 3)
    monkeypatch.setattr(Config, "LOGIN_RATE_LIMIT_WINDOW_SEC", 60)
    return engine, session_factory


def test_two_service_instances_share_failure_count(shared_rate_limit_db):
    worker_a = AuthRateLimitService()
    worker_b = AuthRateLimitService()

    assert worker_a.record_failure("127.0.0.1:alice") == 1
    assert worker_b.record_failure("127.0.0.1:alice") == 2
    assert worker_a.record_failure("127.0.0.1:alice") == 3

    assert worker_a.is_limited("127.0.0.1:alice") is True
    assert worker_b.is_limited("127.0.0.1:alice") is True


def test_expired_window_starts_a_fresh_count(shared_rate_limit_db):
    engine, session_factory = shared_rate_limit_db
    service = AuthRateLimitService()
    for _ in range(3):
        service.record_failure("127.0.0.1:bob")

    with session_factory() as db:
        bucket = db.query(RateLimitBucket).one()
        bucket.window_started_at = datetime.utcnow() - timedelta(seconds=120)
        db.commit()

    assert service.is_limited("127.0.0.1:bob") is False
    assert service.record_failure("127.0.0.1:bob") == 1
    assert service.is_limited("127.0.0.1:bob") is False
