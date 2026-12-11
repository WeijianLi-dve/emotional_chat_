"""Regression tests for personal-user dashboard, privacy, and support features."""

from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    ChatMessage,
    ChatSession,
    ContinuityPromptDismissal,
    MemoryItem,
)
from backend.services import personal_product_service as personal_module
from backend.services.personal_product_service import PersonalProductService


@pytest.fixture()
def personal_service(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'personal.db'}",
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
        personal_module,
        "DatabaseManager",
        TestDatabaseManager,
    )
    return PersonalProductService(), session_factory


def test_encrypted_backup_rejects_wrong_password_and_tampering():
    snapshot = {"sessions": [], "personal_product": {"note": "私密内容"}}
    envelope = PersonalProductService._encrypt_snapshot(
        snapshot,
        "correct-password",
    )

    assert PersonalProductService._decrypt_envelope(
        envelope,
        "correct-password",
    ) == snapshot
    with pytest.raises(ValueError, match="密码不正确"):
        PersonalProductService._decrypt_envelope(envelope, "wrong-password")

    envelope["ciphertext"] = envelope["ciphertext"][:-4] + "AAAA"
    with pytest.raises(ValueError):
        PersonalProductService._decrypt_envelope(
            envelope,
            "correct-password",
        )


def test_favorite_set_is_idempotent(personal_service):
    service, _session_factory = personal_service
    payload = {
        "resource_type": "answer",
        "resource_id": "42",
        "title": "一条回答",
        "summary": "收藏内容",
    }

    assert service.toggle_favorite("alice", favorite=True, **payload)[
        "favorite"
    ]
    assert service.toggle_favorite("alice", favorite=True, **payload)[
        "favorite"
    ]
    assert len(service.list_favorites("alice")) == 1

    assert not service.toggle_favorite("alice", favorite=False, **payload)[
        "favorite"
    ]
    assert not service.toggle_favorite("alice", favorite=False, **payload)[
        "favorite"
    ]
    assert service.list_favorites("alice") == []


def test_favorite_pages_use_cursors_and_return_type_counts(personal_service):
    service, _session_factory = personal_service
    for index in range(7):
        resource_type = "answer" if index % 2 == 0 else "practice"
        service.toggle_favorite(
            "alice",
            resource_type=resource_type,
            resource_id=str(index + 1),
            title=f"收藏 {index + 1}",
            summary="",
            favorite=True,
        )
    service.toggle_favorite(
        "bob",
        resource_type="answer",
        resource_id="bob-only",
        title="Bob 的收藏",
        summary="",
        favorite=True,
    )

    first = service.list_favorites_page("alice", limit=3)
    second = service.list_favorites_page(
        "alice",
        limit=3,
        cursor=first["next_cursor"],
    )
    last = service.list_favorites_page(
        "alice",
        limit=3,
        cursor=second["next_cursor"],
    )

    assert first["total"] == 7
    assert first["type_counts"] == {"answer": 4, "practice": 3}
    assert first["has_more"] is True
    assert len(first["favorites"]) == 3
    assert len(second["favorites"]) == 3
    assert len(last["favorites"]) == 1
    assert first["favorites"][0]["title"] == "收藏 7"
    assert {
        item["favorite_id"]
        for item in first["favorites"] + second["favorites"] + last["favorites"]
    } == {item["favorite_id"] for item in service.list_favorites("alice")}
    assert last["has_more"] is False
    assert last["next_cursor"] is None


def test_favorite_page_rejects_invalid_cursor(personal_service):
    service, _session_factory = personal_service

    with pytest.raises(ValueError, match="分页游标无效"):
        service.list_favorites_page("alice", limit=24, cursor="not-a-cursor")


def test_answer_favorite_returns_its_source_session(personal_service):
    service, session_factory = personal_service
    with session_factory() as db:
        db.add(
            ChatSession(
                session_id="session-alice",
                user_id="alice",
                title="一段对话",
            )
        )
        message = ChatMessage(
            session_id="session-alice",
            user_id="alice",
            role="assistant",
            content="一段值得再次查看的回答",
        )
        db.add(message)
        db.commit()
        db.refresh(message)
        message_id = message.id

    service.toggle_favorite(
        "alice",
        resource_type="answer",
        resource_id=str(message_id),
        title="收藏回答",
        summary="回答摘要",
        favorite=True,
    )

    favorite = service.list_favorites_page("alice")["favorites"][0]
    assert favorite["session_id"] == "session-alice"
    assert favorite["message_id"] == message_id


def test_app_lock_requires_current_pin_for_changes(personal_service):
    service, _session_factory = personal_service
    status = service.configure_app_lock(
        "alice",
        enabled=True,
        pin="1234",
        biometric_enabled=True,
        auto_lock_minutes=5,
    )

    assert status["enabled"] is True
    assert status["has_pin"] is True
    assert service.verify_app_lock("alice", "1234") is True
    assert service.verify_app_lock("alice", "9999") is False

    with pytest.raises(PermissionError):
        service.configure_app_lock(
            "alice",
            enabled=True,
            pin="5678",
            biometric_enabled=True,
            auto_lock_minutes=5,
            current_pin="",
        )
    with pytest.raises(PermissionError):
        service.configure_app_lock(
            "alice",
            enabled=False,
            pin="",
            biometric_enabled=True,
            auto_lock_minutes=5,
            current_pin="9999",
        )

    service.reset_app_lock("alice")
    reset = service.app_lock_status("alice")
    assert reset["enabled"] is False
    assert reset["has_pin"] is False
    assert service.verify_app_lock("alice", "1234") is False


def test_personal_records_and_dismissals_are_user_scoped(personal_service):
    service, session_factory = personal_service
    alice_contact = service.save_contact(
        "alice",
        {
            "name": "Alice 的朋友",
            "email": "alice@example.com",
            "consent_confirmed": True,
            "enabled": True,
        },
    )
    service.save_contact(
        "bob",
        {
            "name": "Bob 的朋友",
            "email": "bob@example.com",
            "consent_confirmed": True,
            "enabled": True,
        },
    )

    assert [item["name"] for item in service.list_contacts("alice")] == [
        "Alice 的朋友"
    ]
    assert [item["name"] for item in service.list_contacts("bob")] == [
        "Bob 的朋友"
    ]
    with pytest.raises(LookupError):
        service.save_contact(
            "bob",
            {
                "name": "越权修改",
                "consent_confirmed": True,
                "enabled": True,
            },
            contact_id=alice_contact["contact_id"],
        )
    assert (
        service.delete_contact("bob", alice_contact["contact_id"]) is False
    )

    with session_factory() as db:
        db.add_all(
            [
                MemoryItem(
                    memory_id="memory_alice",
                    user_id="alice",
                    content="最近在准备考试",
                    summary="准备考试",
                    memory_type="event",
                    is_active=True,
                    importance=0.9,
                    user_confirmed=True,
                    created_at=datetime.utcnow(),
                ),
                MemoryItem(
                    memory_id="memory_bob",
                    user_id="bob",
                    content="最近开始跑步",
                    summary="开始跑步",
                    memory_type="event",
                    is_active=True,
                    importance=0.9,
                    user_confirmed=True,
                    created_at=datetime.utcnow(),
                ),
            ]
        )
        db.commit()

    service.dismiss_continuity("alice", "memory_alice")
    assert service.continuity_prompts("alice") == []
    assert [
        item["source_memory_id"]
        for item in service.continuity_prompts("bob")
    ] == ["memory_bob"]

    with session_factory() as db:
        dismissal = db.query(ContinuityPromptDismissal).one()
        assert dismissal.user_id == "alice"


def test_restore_personal_snapshot_is_idempotent(personal_service):
    service, _session_factory = personal_service
    event_date = datetime(2026, 11, 20, 8, 0).isoformat()
    snapshot = {
        "sessions": [],
        "messages": [],
        "growth_plans": [],
        "growth_checkins": [],
        "mood_journal": [],
        "memories": [],
        "personal_product": {
            "safety_plan": {
                "warning_signs": ["连续失眠"],
                "coping_steps": ["联系朋友"],
                "safe_environment": "收起危险物品",
                "professional_contacts": [],
            },
            "trusted_contacts": [
                {
                    "contact_id": "contact_restore",
                    "name": "小林",
                    "relationship": "朋友",
                    "email": "lin@example.com",
                    "phone": "13800000000",
                    "consent_confirmed": True,
                    "enabled": True,
                }
            ],
            "memory_summaries": [
                {
                    "summary_id": "summary_restore",
                    "title": "重要关系",
                    "summary": "与朋友保持联系",
                    "tags": ["relationship"],
                    "source_memory_ids": [],
                    "user_confirmed": True,
                }
            ],
            "favorites": [
                {
                    "resource_type": "answer",
                    "resource_id": "answer_1",
                    "title": "有帮助的回答",
                    "summary": "呼吸练习",
                }
            ],
            "timeline": [
                {
                    "event_id": "timeline_restore",
                    "title": "完成一次练习",
                    "description": "感觉更平静",
                    "event_type": "milestone",
                    "tags": ["练习"],
                    "event_date": event_date,
                }
            ],
            "message_metadata": {},
        },
    }
    envelope = service._encrypt_snapshot(snapshot, "backup-password")

    service.restore_encrypted_backup(
        "alice",
        envelope,
        "backup-password",
    )
    service.restore_encrypted_backup(
        "alice",
        envelope,
        "backup-password",
    )

    assert len(service.list_contacts("alice")) == 1
    assert len(service.list_memory_summaries("alice")) == 1
    assert len(service.list_favorites("alice")) == 1
    restored_plan = service.get_safety_plan("alice")
    assert restored_plan["safe_environment"] == "收起危险物品"
    assert restored_plan["updated_at"].endswith("Z")


def test_generate_memory_summaries_reuses_and_deduplicates_by_type(
    personal_service,
):
    service, session_factory = personal_service
    with session_factory() as db:
        db.add_all(
            [
                MemoryItem(
                    memory_id="memory_relationship_1",
                    user_id="alice",
                    content="最近在和母亲修复关系",
                    summary="与母亲保持联系",
                    memory_type="relationship",
                    is_active=True,
                    importance=0.9,
                    user_confirmed=True,
                    created_at=datetime.utcnow(),
                ),
                MemoryItem(
                    memory_id="memory_relationship_2",
                    user_id="alice",
                    content="周末会和朋友散步",
                    summary="朋友支持",
                    memory_type="relationship",
                    is_active=True,
                    importance=0.8,
                    user_confirmed=True,
                    created_at=datetime.utcnow(),
                ),
            ]
        )
        db.commit()

    for _ in range(2):
        service.save_memory_summary(
            "alice",
            {
                "title": "重要关系",
                "summary": "旧的自动摘要",
                "tags": ["relationship"],
                "source_memory_ids": ["old"],
                "user_confirmed": False,
            },
        )

    first = service.generate_memory_summaries("alice")
    second = service.generate_memory_summaries("alice")
    summaries = service.list_memory_summaries("alice")

    assert len(first) == 1
    assert len(second) == 1
    assert len(summaries) == 1
    assert summaries[0]["title"] == "重要关系"
    assert summaries[0]["tags"] == [
        "relationship",
        "auto_generated",
    ]
    assert "朋友支持" in summaries[0]["summary"]
