"""A/B experiment configuration regression tests."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.ab_testing.ab_test_manager import ABTestConfig, ABTestManager
from backend.ab_testing.event_logger import EventLogger
from backend.database import ABTestEvent, ABTestGroupAssignment, Base


def test_experiment_normalizes_timezone_aware_dates_to_naive_utc():
    start = datetime.now(timezone.utc) - timedelta(minutes=1)
    end = datetime.now(timezone.utc) + timedelta(hours=1)
    config = ABTestConfig(
        experiment_id="experiment-aware",
        name="共情与行动",
        description="test",
        groups=["A", "B"],
        weights=[0.5, 0.5],
        start_date=start,
        end_date=end,
        enabled=True,
        metadata={"prompt_variants": {"A": "简洁", "B": "共情"}},
    )

    assert config.start_date.tzinfo is None
    assert config.end_date.tzinfo is None
    assert config.is_active() is True
    assert config.to_dict()["is_active"] is True


def test_assignments_and_responses_are_persisted_to_statistics_tables(monkeypatch):
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    import backend.database as database_module

    monkeypatch.setattr(
        database_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    config = ABTestConfig(
        experiment_id="experiment-events",
        name="事件持久化",
        description="test",
        groups=["A", "B"],
        weights=[0.5, 0.5],
        start_date=datetime.utcnow() - timedelta(minutes=1),
    )
    manager = ABTestManager(event_logger=EventLogger(storage_backend="database"))
    manager.register_experiment(config)

    group = manager.assign_user_to_group("user-events", config.experiment_id)
    manager.log_response(
        user_id="user-events",
        experiment_id=config.experiment_id,
        session_id="session-events",
        user_message="测试消息",
        bot_response="测试回答",
        response_time=0.5,
        model_used="test-model",
    )

    assert group in {"A", "B"}
    with session_factory() as db:
        assignment = (
            db.query(ABTestGroupAssignment)
            .filter(
                ABTestGroupAssignment.user_id == "user-events",
                ABTestGroupAssignment.experiment_id == config.experiment_id,
            )
            .one()
        )
        events = (
            db.query(ABTestEvent)
            .filter(ABTestEvent.experiment_id == config.experiment_id)
            .all()
        )
        assert assignment.group == group
        assert {event.event_type for event in events} == {
            "session_start",
            "response_received",
        }


def test_new_manager_reads_durable_assignment(monkeypatch):
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    class TestDatabaseManager:
        def __init__(self):
            self.db = session_factory()

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            self.db.close()

    import backend.database as database_module

    monkeypatch.setattr(database_module, "DatabaseManager", TestDatabaseManager)
    config = ABTestConfig(
        experiment_id="experiment-durable",
        name="多进程稳定分组",
        description="test",
        groups=["A", "B"],
        weights=[0.5, 0.5],
        start_date=datetime.utcnow() - timedelta(minutes=1),
    )
    first = ABTestManager(event_logger=EventLogger(storage_backend="database"))
    first.register_experiment(config)
    assigned = first.assign_user_to_group("user-durable", config.experiment_id)

    second = ABTestManager(event_logger=EventLogger(storage_backend="database"))
    second.register_experiment(config)
    assert second.get_user_group("user-durable", config.experiment_id) == assigned
