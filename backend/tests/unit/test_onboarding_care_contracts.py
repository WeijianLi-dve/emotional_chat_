"""Regression tests for onboarding preferences and care notification controls."""

import asyncio
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    CarePreference,
    ProactiveCareTask,
    SelfHelpPracticeRecord,
    UserFeedback,
)
from backend.models import PersonalizationUpdateRequest
from backend.routers import personalization as personalization_module
from backend.services import personal_growth_workspace_service as growth_module
from backend.services import personal_product_service as personal_module
from backend.services import proactive_care_service as care_module
from backend.services.personal_growth_workspace_service import (
    PersonalGrowthWorkspaceService,
)
from backend.services.personal_product_service import PersonalProductService
from backend.services.personalization_service import get_personalization_service
from backend.services.proactive_care_service import ProactiveCareService
from backend.services.prompt_composer import PromptComposer


@pytest.fixture()
def isolated_session_factory(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'onboarding.db'}",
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
        care_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    monkeypatch.setattr(
        personal_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    monkeypatch.setattr(
        growth_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    return session_factory


def test_onboarding_preferences_are_rendered_as_user_facing_prompt():
    prompt = PromptComposer(
        {
            "communication_preferences": {
                "user_nickname": "小林",
                "boundary_notes": "不要连续追问，少用口号。",
                "long_term_memory_policy": "disabled",
                "onboarding_completed": True,
            }
        }
    ).compose(context="今天有点累")

    assert "称呼用户为: 小林" in prompt
    assert "用户明确的交流边界: 不要连续追问，少用口号。" in prompt
    assert "long_term_memory_policy" not in prompt
    assert "onboarding_completed" not in prompt


def test_onboarding_update_clears_personalization_cache(isolated_session_factory):
    service = get_personalization_service()
    service.update_config_in_cache(
        "alice",
        {"communication_preferences": {"user_nickname": "旧称呼"}},
    )

    with isolated_session_factory() as db:
        result = asyncio.run(
            personalization_module.create_or_update_config(
                "alice",
                PersonalizationUpdateRequest(
                    tone="温和",
                    communication_preferences={
                        "user_nickname": "小林",
                        "boundary_notes": "不要连续追问",
                        "onboarding_completed": True,
                    },
                ),
                db,
            )
        )

    assert result["config"]["communication_preferences"]["user_nickname"] == "小林"
    assert "alice" not in service._cache


def test_care_categories_pause_and_resume_are_persisted(
    isolated_session_factory,
):
    service = ProactiveCareService()
    updated = service.update_preferences(
        "alice",
        enabled=False,
        growth_reminders_enabled=False,
        weekly_review_enabled=False,
    )

    assert updated["enabled"] is False
    assert updated["growth_reminders_enabled"] is False
    assert updated["weekly_review_enabled"] is False

    paused = service.pause_care("alice", minutes=60)
    assert paused["paused_until"] is not None
    assert paused["minutes"] == 60

    resumed = service.pause_care("alice", minutes=0)
    assert resumed["paused_until"] is None

    with isolated_session_factory() as db:
        row = db.query(CarePreference).filter_by(user_id="alice").one()
        assert row.enabled is False
        assert row.growth_reminders_enabled is False
        assert row.weekly_review_enabled is False


def test_weekly_review_reminder_is_scheduled_and_cancelled_by_category(
    isolated_session_factory,
):
    service = ProactiveCareService()
    service.update_preferences(
        "alice",
        enabled=True,
        growth_reminders_enabled=True,
        weekly_review_enabled=True,
    )

    scheduled = service.ensure_weekly_review_task("alice")
    assert scheduled["task_type"] == "weekly_review"
    assert scheduled["status"] == "pending"

    service.update_preferences("alice", weekly_review_enabled=False)
    with isolated_session_factory() as db:
        task = (
            db.query(ProactiveCareTask)
            .filter_by(task_id=scheduled["task_id"])
            .one()
        )
        assert task.status == "cancelled"
    assert service.ensure_weekly_review_task("alice") is None


def test_weekly_helpful_review_aggregates_recent_user_data(
    isolated_session_factory,
):
    now = datetime.utcnow()
    with isolated_session_factory() as db:
        db.add_all(
            [
                SelfHelpPracticeRecord(
                    record_id="practice_1",
                    user_id="alice",
                    content_id="breathing_4_6",
                    rating=5,
                    helpful=True,
                    created_at=now,
                ),
                SelfHelpPracticeRecord(
                    record_id="practice_2",
                    user_id="alice",
                    content_id="breathing_4_6",
                    rating=4,
                    helpful=True,
                    created_at=now,
                ),
                UserFeedback(
                    user_id="alice",
                    feedback_type="felt_heard",
                    created_at=now,
                ),
                UserFeedback(
                    user_id="bob",
                    feedback_type="helpful",
                    created_at=now,
                ),
            ]
        )
        db.commit()

    review = PersonalProductService().weekly_helpful_review("alice")

    assert review["helpful_feedback_count"] == 1
    assert review["practices"][0]["content_id"] == "breathing_4_6"
    assert review["practices"][0]["practice_count"] == 2
    assert review["practices"][0]["average_rating"] == 4.5
    assert "不是诊断" in review["privacy_note"]


def test_self_help_library_serializes_practice_time_as_utc(
    isolated_session_factory,
):
    with isolated_session_factory() as db:
        db.add(
            SelfHelpPracticeRecord(
                record_id="practice_utc",
                user_id="alice",
                content_id="sleep_wind_down",
                duration_seconds=600,
                completed=True,
                helpful=True,
                created_at=datetime(2026, 12, 11, 4, 48, 0),
            )
        )
        db.commit()

    library = PersonalGrowthWorkspaceService().list_library("alice")
    sleep_item = next(item for item in library["items"] if item["content_id"] == "sleep_wind_down")

    assert sleep_item["history"]["last_at"].endswith("Z")
    assert library["recent_records"][0]["created_at"].endswith("Z")


def test_self_help_practice_session_persists_and_is_user_scoped(
    isolated_session_factory,
):
    service = PersonalGrowthWorkspaceService()
    saved = service.save_practice_session(
        "alice",
        content_id="breathing_4_6",
        total_seconds=180,
        remaining_seconds=121,
        status="paused",
        deadline_at=None,
    )

    assert saved["session"]["remaining_seconds"] == 121
    assert saved["session"]["status"] == "paused"
    restored = service.get_practice_session("alice")
    assert restored["session"]["content_id"] == "breathing_4_6"
    assert restored["session"]["remaining_seconds"] == 121
    assert service.get_practice_session("bob")["session"] is None

    reset = service.save_practice_session(
        "alice",
        content_id="breathing_4_6",
        total_seconds=180,
        remaining_seconds=180,
        status="ready",
        deadline_at=None,
    )
    assert reset["session"]["remaining_seconds"] == 180
    assert reset["session"]["elapsed_seconds"] == 0

    service.clear_practice_session("alice")
    assert service.get_practice_session("alice")["session"] is None


def test_switching_practice_keeps_each_plan_progress(
    isolated_session_factory,
):
    service = PersonalGrowthWorkspaceService()
    service.save_practice_session(
        "alice",
        content_id="breathing_4_6",
        total_seconds=180,
        remaining_seconds=121,
        status="paused",
        deadline_at=None,
    )
    service.save_practice_session(
        "alice",
        content_id="grounding_54321",
        total_seconds=240,
        remaining_seconds=200,
        status="paused",
        deadline_at=None,
    )

    sessions = service.list_practice_sessions("alice")["sessions"]
    by_content = {item["content_id"]: item for item in sessions}
    assert by_content["breathing_4_6"]["remaining_seconds"] == 121
    assert by_content["grounding_54321"]["remaining_seconds"] == 200

    service.clear_practice_session(
        "alice",
        content_id="grounding_54321",
    )
    remaining = service.list_practice_sessions("alice")["sessions"]
    assert [item["content_id"] for item in remaining] == ["breathing_4_6"]


def test_emotion_action_plan_returns_small_user_controlled_next_steps(
    isolated_session_factory,
):
    service = PersonalProductService()
    plan = service.emotion_action_plan(
        "alice",
        mood="anxious",
        intensity=8,
        note="明天要汇报，睡不着",
    )

    assert plan["intensity"] == 8
    assert {item["type"] for item in plan["options"]} == {
        "practice",
        "chat",
        "safety_plan",
    }
    assert plan["options"][0]["content_id"] == "grounding_54321"
    assert "睡不着" in plan["options"][1]["prompt"]
    assert "不构成诊断" in plan["privacy_note"]
