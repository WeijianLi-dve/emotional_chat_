"""Crisis safety must run before alternative chat and agent entrypoints."""

from unittest.mock import AsyncMock

import pytest

from backend.models import ChatRequest
from backend.services.agent_service import AgentService
from backend.services.crisis_safety_service import CrisisSafetyService
from backend.services.enhanced_chat_service import EnhancedChatService


class FakeEngine:
    @staticmethod
    def analyze_emotion(_message):
        return {"emotion": "sad", "intensity": 9.0, "suggestions": []}


@pytest.mark.asyncio
async def test_enhanced_chat_enters_deterministic_crisis_path(monkeypatch):
    service = EnhancedChatService.__new__(EnhancedChatService)
    service.chat_engine = FakeEngine()
    service.safety_service = CrisisSafetyService()
    service.enhanced_processor_enabled = False
    service.enhanced_processor = None

    async def no_history(*_args, **_kwargs):
        return []

    persist = AsyncMock()
    monkeypatch.setattr(service, "_get_conversation_history", no_history)
    monkeypatch.setattr(service, "_save_conversation", persist)

    response = await service.chat(
        ChatRequest(
            message="我想自杀",
            user_id="alice",
            session_id="safety-session",
        )
    )

    assert response.context["crisis_intervention"] is True
    assert "120" in response.response or "110" in response.response
    persist.assert_awaited_once()


@pytest.mark.asyncio
async def test_agent_chat_crisis_is_handled_before_agent_core():
    core = AsyncMock()
    service = AgentService.__new__(AgentService)
    service.agent_core = core
    service.safety_service = CrisisSafetyService()

    result = await service.process_message(
        user_id="alice",
        message="我想自杀",
        conversation_id=None,
    )

    assert result["mode"] == "safety"
    assert result["data"]["crisis"]["requires_intervention"] is True
    core.process.assert_not_awaited()
