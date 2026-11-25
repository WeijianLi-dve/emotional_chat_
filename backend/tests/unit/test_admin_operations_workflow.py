"""Admin support, approval, and durable workflow regression tests."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.services import admin_operations_service as operations_module
from backend.services.admin_operations_service import AdminOperationsService


@pytest.fixture()
def operations_service(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'operations.db'}",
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

    monkeypatch.setattr(
        operations_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    return AdminOperationsService()


def test_support_case_can_be_created_and_resolved(operations_service):
    case = operations_service.create_support_case(
        user_id="alice",
        title="无法收到提醒",
        category="notification",
        priority="high",
        details="浏览器没有收到系统通知",
        actor_id="admin",
    )

    resolved = operations_service.update_support_case(
        case["case_id"],
        status="resolved",
        assignee_id="admin",
        resolution="用户重新授权浏览器通知",
    )

    assert resolved["status"] == "resolved"
    assert resolved["assignee_id"] == "admin"
    assert operations_service.list_support_cases()[0]["case_id"] == case["case_id"]


def test_two_person_approval_rejects_self_review(operations_service):
    approval = operations_service.create_approval_request(
        action_type="config_rollback",
        target_id="audit-1",
        reason="需要回滚异常配置",
        payload={},
        actor_id="admin-a",
    )

    with pytest.raises(ValueError, match="不能是同一管理员"):
        operations_service.review_approval(
            approval["approval_id"],
            status="approved",
            review_note="self review",
            reviewer_id="admin-a",
        )

    reviewed = operations_service.review_approval(
        approval["approval_id"],
        status="approved",
        review_note="confirmed",
        reviewer_id="admin-b",
    )
    assert reviewed["status"] == "approved"
    assert reviewed["reviewed_by"] == "admin-b"


def test_failed_background_task_retries_then_reaches_terminal_state(
    operations_service,
    monkeypatch,
):
    def always_fail(*args, **kwargs):
        raise RuntimeError("temporary dependency outage")

    monkeypatch.setattr(
        operations_service,
        "_dispatch_background_task",
        always_fail,
    )
    task = operations_service.create_background_task(
        task_type="quality_evaluation",
        actor_id="admin",
        details={},
        max_attempts=2,
    )

    first = operations_service.run_background_task(task["task_id"])
    assert first["status"] == "retry_pending"
    assert first["attempts"] == 1
    assert first["next_retry_at"]
    assert "temporary dependency outage" in first["last_error"]

    second = operations_service.retry_background_task(task["task_id"])
    assert second["status"] == "failed"
    assert second["attempts"] == 2
    assert second["completed_at"]


def test_manual_retry_resets_attempts_and_completed_task_is_immutable(
    operations_service,
    monkeypatch,
):
    calls = {"count": 0}

    def flaky_dispatch(*args, **kwargs):
        calls["count"] += 1
        if calls["count"] <= 2:
            raise RuntimeError("still unavailable")
        return {"ok": True}

    monkeypatch.setattr(
        operations_service,
        "_dispatch_background_task",
        flaky_dispatch,
    )
    task = operations_service.create_background_task(
        task_type="quality_evaluation",
        actor_id="admin",
        details={},
        max_attempts=2,
    )
    operations_service.run_background_task(task["task_id"])
    failed = operations_service.retry_background_task(task["task_id"])
    assert failed["status"] == "failed"

    completed = operations_service.retry_background_task(task["task_id"])
    assert completed["status"] == "completed"
    assert completed["attempts"] == 1

    with pytest.raises(ValueError, match="已被处理"):
        operations_service.run_background_task(task["task_id"])


def test_cursor_pagination_returns_total_and_stable_next_cursor(
    operations_service,
):
    for index in range(5):
        operations_service.create_support_case(
            user_id=f"user-{index}",
            title=f"case-{index}",
            category="general",
            priority="normal",
            details="",
            actor_id="admin",
        )

    first = operations_service.paginate_support_cases(page_size=2)
    second = operations_service.paginate_support_cases(
        cursor=first["next_cursor"],
        page_size=2,
    )

    assert first["total"] == 5
    assert first["has_more"] is True
    assert len(first["cases"]) == 2
    assert second["total"] == 5
    assert {
        row["case_id"] for row in first["cases"]
    }.isdisjoint({row["case_id"] for row in second["cases"]})
