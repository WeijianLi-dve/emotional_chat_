"""Regression tests for user-controlled message and safety corrections."""

import json
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    ChatMessage,
    ChatSession,
    CrisisEvent,
    EmotionAnalysis,
)
from backend.services import chat_service as chat_module
from backend.services import crisis_safety_service as crisis_module
from backend.services.chat_service import ChatService
from backend.services.crisis_safety_service import CrisisSafetyService
from backend.services.field_encryption import decrypt_sensitive_field


@pytest.fixture()
def correction_db(tmp_path, monkeypatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'correction.db'}",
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

    monkeypatch.setattr(chat_module, "DatabaseManager", TestDatabaseManager)
    monkeypatch.setattr(crisis_module, "DatabaseManager", TestDatabaseManager)
    return session_factory


@pytest.mark.asyncio
async def test_user_confirmed_emotion_updates_message_and_legacy_analysis(correction_db):
    with correction_db() as db:
        db.add(ChatSession(session_id="session-a", user_id="alice", title="测试"))
        message = ChatMessage(
            session_id="session-a",
            user_id="alice",
            role="user",
            content="今天只是有点累",
            emotion="sad",
            emotion_intensity=8,
            created_at=datetime.utcnow(),
        )
        db.add(message)
        db.flush()
        db.add(
            EmotionAnalysis(
                session_id="session-a",
                user_id="alice",
                message_id=message.id,
                emotion="sad",
                intensity=8,
                keywords="[]",
                suggestions="[]",
            )
        )
        db.commit()
        message_id = message.id

    service = ChatService.__new__(ChatService)
    result = await service.update_message_emotion(
        session_id="session-a",
        user_id="alice",
        message_id=message_id,
        emotion="calm",
        intensity=3.2,
    )

    assert result["message"]["emotion"] == "calm"
    assert result["message"]["emotion_intensity"] == 3.2
    assert result["updated_analysis_rows"] == 1
    with correction_db() as db:
        message = db.query(ChatMessage).filter(ChatMessage.id == message_id).one()
        analysis = (
            db.query(EmotionAnalysis)
            .filter(EmotionAnalysis.message_id == message_id)
            .one()
        )
        assert message.emotion == "calm"
        assert analysis.emotion == "calm"
        assert analysis.intensity == 3.2


@pytest.mark.asyncio
async def test_emotion_correction_cannot_cross_user_scope(correction_db):
    with correction_db() as db:
        db.add(ChatSession(session_id="session-a", user_id="alice", title="测试"))
        message = ChatMessage(
            session_id="session-a",
            user_id="alice",
            role="user",
            content="一句私密消息",
            emotion="neutral",
            emotion_intensity=3,
            created_at=datetime.utcnow(),
        )
        db.add(message)
        db.commit()
        message_id = message.id

    service = ChatService.__new__(ChatService)
    with pytest.raises(LookupError):
        await service.update_message_emotion(
            session_id="session-a",
            user_id="bob",
            message_id=message_id,
            emotion="sad",
        )


def test_false_positive_correction_stores_only_reason_code(correction_db):
    with correction_db() as db:
        db.add(
            CrisisEvent(
                event_id="crisis-a",
                user_id="alice",
                session_id="session-a",
                risk_level="elevated",
                risk_score=4,
                signals="[]",
                status="open",
            )
        )
        db.commit()

    event = CrisisSafetyService().acknowledge_safe(
        "crisis-a",
        "alice",
        reason_code="literature",
    )

    assert event["status"] == "self_reported_safe"
    with correction_db() as db:
        row = db.query(CrisisEvent).filter(CrisisEvent.event_id == "crisis-a").one()
        audit = json.loads(decrypt_sensitive_field(row.resolution_note))
        assert audit == {
            "kind": "user_correction",
            "reason_code": "literature",
        }

    with pytest.raises(LookupError):
        CrisisSafetyService().acknowledge_safe(
            "crisis-a",
            "bob",
            reason_code="safe_now",
        )
