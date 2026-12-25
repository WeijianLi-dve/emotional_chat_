"""Regression tests for duplicate growth-plan prevention."""

from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    ChatMessage,
    EmotionAnalysis,
    GrowthPlan,
    GrowthPlanCheckin,
    MoodJournalEntry,
)
from backend.services import growth_service as growth_module
from backend.services.field_encryption import encrypt_sensitive_field
from backend.services.growth_service import GrowthService


@pytest.fixture()
def growth_service_with_db(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'growth.db'}",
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
        growth_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    service = GrowthService()
    service._test_session_factory = session_factory
    return service


def test_duplicate_active_plan_title_is_rejected(growth_service_with_db):
    service = growth_service_with_db
    first = service.create_plan(
        "alice",
        title="每周三次轻量活动",
        goal="散步或拉伸",
        motivation="先建立稳定节奏",
        target_date=None,
        weekly_target=3,
    )

    with pytest.raises(ValueError, match="同名成长计划"):
        service.create_plan(
            "alice",
            title="  每周三次轻量活动  ",
            goal="内容相同",
            motivation="内容相同",
            target_date=None,
            weekly_target=3,
        )

    assert [item["plan_id"] for item in service.list_plans("alice")] == [
        first["plan_id"]
    ]


def test_same_title_can_be_created_after_previous_plan_is_archived(
    growth_service_with_db,
):
    service = growth_service_with_db
    first = service.create_plan(
        "alice",
        title="睡前放松",
        goal="固定睡前流程",
        motivation="改善睡眠",
        target_date=None,
        weekly_target=5,
    )
    service.update_plan("alice", first["plan_id"], {"status": "archived"})

    second = service.create_plan(
        "alice",
        title="睡前放松",
        goal="重新建立睡前流程",
        motivation="重新开始",
        target_date=None,
        weekly_target=4,
    )

    assert second["plan_id"] != first["plan_id"]


def test_completed_plan_still_blocks_same_title_recreation(
    growth_service_with_db,
):
    service = growth_service_with_db
    first = service.create_plan(
        "alice",
        title="每周三次轻量活动",
        goal="散步或拉伸",
        motivation="建立节奏",
        target_date=None,
        weekly_target=3,
    )
    service.add_checkin(
        "alice",
        first["plan_id"],
        progress=100,
        mood="平静",
        note="完成",
    )

    with pytest.raises(ValueError, match="仅归档后"):
        service.create_plan(
            "alice",
            title="每周三次轻量活动",
            goal="重复创建",
            motivation="重复创建",
            target_date=None,
            weekly_target=3,
        )


def test_emotion_calendar_surfaces_moods_from_growth_checkins(
    growth_service_with_db,
):
    service = growth_service_with_db
    with service._test_session_factory() as db:
        db.add_all(
            [
                GrowthPlanCheckin(
                    checkin_id="checkin_alice",
                    plan_id="plan_alice",
                    user_id="alice",
                    progress=40,
                    mood="平静",
                    checkin_date=datetime(2026, 11, 21, 1, 15),
                ),
                GrowthPlanCheckin(
                    checkin_id="checkin_bob",
                    plan_id="plan_bob",
                    user_id="bob",
                    progress=80,
                    mood="焦虑",
                    checkin_date=datetime(2026, 11, 21, 2, 0),
                ),
            ]
        )
        db.commit()

    calendar = service.emotion_calendar("alice", year=2026, month=11)
    day = calendar["days"][20]

    assert day["analysis_count"] == 0
    assert day["checkins"] == 1
    assert day["checkin_moods"] == {"平静": 1}
    assert day["checkin_dominant_emotion"] == "平静"
    assert calendar["dominant_emotion"] == "平静"


def test_emotion_calendar_uses_chat_message_emotions_without_double_counting(
    growth_service_with_db,
):
    service = growth_service_with_db
    with service._test_session_factory() as db:
        messages = [
            ChatMessage(
                session_id="session_alice",
                user_id="alice",
                role="user",
                content="weather",
                emotion="neutral",
                emotion_intensity=5.0,
                created_at=datetime(2026, 11, 23, 1, 0),
            ),
            ChatMessage(
                session_id="session_alice",
                user_id="alice",
                role="user",
                content="book",
                emotion="sad",
                emotion_intensity=9.0,
                created_at=datetime(2026, 11, 23, 2, 0),
            ),
            ChatMessage(
                session_id="session_alice",
                user_id="alice",
                role="user",
                content="choice",
                emotion="lonely",
                emotion_intensity=3.0,
                created_at=datetime(2026, 11, 23, 3, 0),
            ),
        ]
        db.add_all(messages)
        db.flush()
        db.add(
            EmotionAnalysis(
                session_id="session_alice",
                user_id="alice",
                message_id=messages[0].id,
                emotion="neutral",
                intensity=5.0,
                created_at=datetime(2026, 11, 23, 1, 0),
            )
        )
        db.commit()

    calendar = service.emotion_calendar("alice", year=2026, month=11)
    day = calendar["days"][22]

    assert day["analysis_count"] == 3
    assert day["dominant_emotion"] == "sad"
    assert day["mixed_emotion"] is True
    assert day["emotions"] == {"neutral": 1, "sad": 1, "lonely": 1}
    assert day["emotion_mix"][0]["emotion"] == "sad"


def test_emotion_calendar_day_returns_only_owned_journal_notes(
    growth_service_with_db,
):
    service = growth_service_with_db
    with service._test_session_factory() as db:
        db.add_all(
            [
                MoodJournalEntry(
                    entry_id="journal_alice",
                    user_id="alice",
                    mood="anxious",
                    intensity=7,
                    note=encrypt_sensitive_field("那天心里有点乱"),
                    tags="[]",
                    created_at=datetime(2026, 11, 21, 2, 0),
                ),
                MoodJournalEntry(
                    entry_id="journal_bob",
                    user_id="bob",
                    mood="calm",
                    intensity=4,
                    note=encrypt_sensitive_field("不属于 alice 的记录"),
                    tags="[]",
                    created_at=datetime(2026, 11, 21, 2, 0),
                ),
            ]
        )
        db.commit()

    detail = service.emotion_calendar_day(
        "alice",
        date_value="2026-11-21",
    )

    assert detail["date"] == "2026-11-21"
    assert detail["journal_entries"] == 1
    assert [item["entry_id"] for item in detail["journals"]] == [
        "journal_alice"
    ]
    assert detail["journals"][0]["note"] == "那天心里有点乱"

    with pytest.raises(ValueError, match="YYYY-MM-DD"):
        service.emotion_calendar_day("alice", date_value="2026/11/21")


def test_list_plans_hides_legacy_duplicate_active_titles(
    growth_service_with_db,
):
    service = growth_service_with_db
    with service._test_session_factory() as db:
        db.add_all(
            [
                GrowthPlan(
                    plan_id="legacy_plan_1",
                    user_id="alice",
                    title="每周三次轻量活动",
                    goal="旧计划",
                    weekly_target=3,
                    status="active",
                ),
                GrowthPlan(
                    plan_id="legacy_plan_2",
                    user_id="alice",
                    title="每周三次轻量活动",
                    goal="重复计划",
                    weekly_target=3,
                    status="active",
                ),
            ]
        )
        db.commit()

    plans = service.list_plans("alice")

    assert len(plans) == 1
    assert plans[0]["title"] == "每周三次轻量活动"


def test_list_plans_hides_legacy_same_day_completed_duplicates(
    growth_service_with_db,
):
    service = growth_service_with_db
    completed_at = datetime(2026, 11, 20, 10, 0)
    with service._test_session_factory() as db:
        db.add_all(
            [
                GrowthPlan(
                    plan_id="completed_plan_1",
                    user_id="alice",
                    title="每周三次轻量活动",
                    goal="旧计划",
                    weekly_target=3,
                    status="completed",
                    created_at=completed_at,
                ),
                GrowthPlan(
                    plan_id="completed_plan_2",
                    user_id="alice",
                    title="每周三次轻量活动",
                    goal="同日重复计划",
                    weekly_target=3,
                    status="completed",
                    created_at=completed_at,
                ),
            ]
        )
        db.commit()

    plans = service.list_plans("alice")

    assert len(plans) == 1
    assert plans[0]["status"] == "completed"


def test_list_plans_prefers_open_cycle_over_old_completed_title(
    growth_service_with_db,
):
    service = growth_service_with_db
    with service._test_session_factory() as db:
        db.add_all(
            [
                GrowthPlan(
                    plan_id="old_completed",
                    user_id="alice",
                    title="午间散步",
                    weekly_target=3,
                    status="completed",
                ),
                GrowthPlan(
                    plan_id="new_active",
                    user_id="alice",
                    title="午间散步",
                    weekly_target=3,
                    status="active",
                ),
            ]
        )
        db.commit()

    plans = service.list_plans("alice")

    assert len(plans) == 1
    assert plans[0]["plan_id"] == "new_active"
