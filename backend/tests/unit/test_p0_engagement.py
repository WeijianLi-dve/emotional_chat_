"""Regression tests for continuity, quick feedback, rationale, and push."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    CarePreference,
    GrowthPlan,
    GrowthReminder,
    MemoryItem,
    PushSubscription,
    UserPersonalization,
)
from backend.routers import feedback as feedback_module
from backend.services import personal_product_service as personal_module
from backend.services import web_push_service as web_push_module
from backend.services.chat_service import ChatService
from backend.services.personal_product_service import PersonalProductService
from backend.services.web_push_service import WebPushService


@pytest.fixture()
def engagement_db(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'engagement.db'}",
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

    for module in (
        feedback_module,
        personal_module,
        web_push_module,
    ):
        monkeypatch.setattr(module, "DatabaseManager", TestDatabaseManager)
    return session_factory


def test_quick_feedback_updates_conversation_preferences(engagement_db):
    with engagement_db() as db:
        wrapper = SimpleNamespace(db=db)
        applied = feedback_module._apply_quick_feedback_preference(
            wrapper,
            "alice",
            "too_long",
        )
        db.commit()

    assert applied["response_length"] == "short"
    with engagement_db() as db:
        config = db.query(UserPersonalization).filter_by(user_id="alice").one()
        assert config.response_length == "short"
        assert '"brevity": "concise"' in config.communication_preferences


def test_need_space_pauses_care_and_moves_growth_reminders(engagement_db):
    now = datetime.utcnow()
    with engagement_db() as db:
        plan = GrowthPlan(
            plan_id="plan_alice",
            user_id="alice",
            title="散步",
        )
        db.add(plan)
        db.flush()
        reminder = GrowthReminder(
            reminder_id="reminder_alice",
            plan_id=plan.plan_id,
            user_id="alice",
            schedule_time="20:00",
            frequency="daily",
            enabled=True,
            status="pending",
            next_remind_at=now,
        )
        db.add(reminder)
        db.commit()

        applied = feedback_module._apply_quick_feedback_preference(
            SimpleNamespace(db=db),
            "alice",
            "need_space",
        )
        db.commit()

    assert applied["care_paused_until"]
    with engagement_db() as db:
        care = db.query(CarePreference).filter_by(user_id="alice").one()
        reminder = db.query(GrowthReminder).filter_by(
            reminder_id="reminder_alice"
        ).one()
        assert care.paused_until > now
        assert reminder.next_remind_at > now


def test_rationale_memory_references_are_bounded():
    refs = ChatService._serialize_memory_references(
        {
            "memories": {
                "all": [
                    {
                        "id": f"memory_{index}",
                        "summary": "x" * 500,
                        "memory_type": "event",
                    }
                    for index in range(8)
                ]
            }
        }
    )

    assert len(refs) == 5
    assert all(len(item["summary"]) == 220 for item in refs)


def test_push_subscriptions_are_user_scoped(engagement_db):
    service = WebPushService()
    created = service.register_subscription(
        "alice",
        endpoint="https://push.example/subscription/1",
        p256dh="public-key",
        auth="auth-secret",
        user_agent="pytest",
    )
    assert created["enabled"] is True

    with pytest.raises(PermissionError):
        service.register_subscription(
            "bob",
            endpoint="https://push.example/subscription/1",
            p256dh="public-key",
            auth="auth-secret",
        )

    with engagement_db() as db:
        row = db.query(PushSubscription).one()
        assert row.user_id == "alice"

    assert service.remove_subscription("bob", created["subscription_id"]) is False
    assert service.remove_subscription("alice", created["subscription_id"]) is True


def test_continuity_snooze_schedules_user_notification(
    engagement_db,
    monkeypatch,
):
    scheduled = {}

    def fake_schedule(**kwargs):
        scheduled.update(kwargs)
        return {
            "task_id": "care_continuity",
            "scheduled_at": "2026-11-24T12:00:00Z",
        }

    monkeypatch.setattr(
        personal_module.proactive_care_service,
        "schedule_continuity_reminder",
        fake_schedule,
    )
    with engagement_db() as db:
        db.add(
            MemoryItem(
                memory_id="memory_alice",
                user_id="alice",
                content="最近在准备考试",
                summary="准备考试",
                memory_type="event",
                is_active=True,
                created_at=datetime.utcnow(),
            )
        )
        db.commit()

    result = PersonalProductService().snooze_continuity(
        "alice",
        "memory_alice",
        hours=24,
    )

    assert result["snoozed"] is True
    assert scheduled["source_memory_id"] == "memory_alice"
    assert "准备考试" in scheduled["message"]
