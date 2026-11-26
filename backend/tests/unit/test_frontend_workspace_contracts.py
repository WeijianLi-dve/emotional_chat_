"""Contracts supporting the advanced frontend conversation workspace."""

import json
from datetime import datetime
from types import SimpleNamespace

import pytest
from pydantic.v1 import ValidationError

from backend.models import ChatRequest
from backend.services.chat_service import ChatService


def test_chat_request_accepts_incognito_and_known_model_strategy():
    request = ChatRequest(
        message="你好",
        model_strategy="deep",
        incognito=True,
    )
    assert request.model_strategy == "deep"
    assert request.incognito is True


def test_chat_request_rejects_unknown_model_strategy():
    with pytest.raises(ValidationError):
        ChatRequest(message="你好", model_strategy="unknown")


def test_session_metadata_serializes_organization_fields():
    session = SimpleNamespace(
        folder="工作",
        tags='["压力", "睡眠"]',
        pinned=True,
        parent_session_id="parent-1",
        branched_from_message_id=42,
        incognito=True,
        model_strategy="fast",
    )
    result = ChatService._session_metadata(session)

    assert result == {
        "folder": "工作",
        "tags": ["压力", "睡眠"],
        "pinned": True,
        "parent_session_id": "parent-1",
        "branched_from_message_id": 42,
        "incognito": True,
        "model_strategy": "fast",
    }


def test_history_message_restores_persisted_rag_and_activity_metadata():
    message = SimpleNamespace(
        id=9,
        role="assistant",
        content="可解释回答",
        emotion="calm",
        emotion_intensity=4.0,
        created_at=datetime(2026, 11, 20, 10, 0, 0),
        metadata_json=json.dumps(
            {
                "sources": [{"title": "知识库", "snippet": "证据"}],
                "activity": {
                    "usedRag": True,
                    "sourceCount": 1,
                    "intent": "conversation",
                },
                "model_strategy": "balanced",
            },
            ensure_ascii=False,
        ),
    )
    result = ChatService._serialize_history_message(message)

    assert result["sources"][0]["title"] == "知识库"
    assert result["activity"]["usedRag"] is True
    assert result["used_rag"] is True
    assert result["intent"] == "conversation"


def test_history_message_tolerates_legacy_row_without_metadata():
    message = SimpleNamespace(
        id=10,
        role="assistant",
        content="旧消息",
        emotion=None,
        emotion_intensity=None,
        created_at=datetime(2026, 11, 20, 10, 0, 0),
        metadata_json=None,
    )
    result = ChatService._serialize_history_message(message)

    assert result["metadata"] == {}
    assert result["sources"] == []
    assert result["activity"] == {}
    assert result["used_rag"] is False
