"""Regression tests for tool-result and short follow-up continuity."""

import asyncio
from types import SimpleNamespace

import pytest

from backend.models import ChatRequest
from backend.modules.llm.core import llm_with_plugins as plugin_engine_module
from backend.modules.llm.core.llm_with_plugins import EmotionalChatEngineWithPlugins
from backend.services import chat_service as chat_service_module
from backend.services.chat_service import ChatService
from backend.services.crisis_safety_service import CrisisSafetyService


class FakeEngine:
    api_key = "test-key"
    api_base_url = "https://example.invalid/v1"
    model = "test-model"

    @staticmethod
    def analyze_emotion(_message):
        return {
            "emotion": "neutral",
            "intensity": 4.0,
            "suggestions": [],
        }

    @staticmethod
    def _get_personalized_system_prompt(*_args, **_kwargs):
        return "你是心屿"


class FakeContextService:
    async def build_context(self, **_kwargs):
        return {"memories": {"all": []}}


class FakeMemoryService:
    async def process_and_store_memories(self, **_kwargs):
        return []


class FakeRuntimeSkills:
    async def prepare(self, **_kwargs):
        return {
            "emotion": "neutral",
            "emotion_intensity": 4.0,
            "memories": [],
            "planning": {"strategy": "direct_response"},
            "skill_success": {"emotion": True, "memory": True, "planning": True},
            "context": None,
            "memory_skill": None,
            "reflect_skill": None,
        }

    async def finalize(self, *_args, **_kwargs):
        return {"success": True}


class _FakeRagCore:
    def __init__(self):
        self.search_calls = 0

    def search_knowledge_with_metadata(self, *_args, **_kwargs):
        self.search_calls += 1
        return {
            "results": [
                {
                    "content": "不应在指代型追问中追加无关知识",
                    "metadata": {},
                    "confidence": 0.8,
                }
            ],
            "context_text": "无关知识",
            "retrieval": {},
        }


class _FakeRagIntegration:
    def __init__(self):
        self.rag_service = _FakeRagCore()
        self.should_use_calls = 0

    def should_use_rag(self, *_args, **_kwargs):
        self.should_use_calls += 1
        return True


def _message(role: str, content: str):
    return SimpleNamespace(role=role, content=content)


def test_conversation_history_is_restored_oldest_to_newest(monkeypatch):
    class FakeDatabase:
        @staticmethod
        def get_session_messages(_session_id, limit):
            return [
                _message("assistant", "最新助手回复"),
                _message("user", "上一轮用户问题"),
                _message("assistant", "更早助手回复"),
            ]

    class FakeDatabaseManager:
        def __enter__(self):
            return FakeDatabase()

        def __exit__(self, *_args):
            return False

    monkeypatch.setattr(
        chat_service_module,
        "DatabaseManager",
        FakeDatabaseManager,
    )
    service = ChatService.__new__(ChatService)

    history = asyncio.run(service._get_conversation_history("session", limit=8))

    assert [item["content"] for item in history] == [
        "更早助手回复",
        "上一轮用户问题",
        "最新助手回复",
    ]


def test_plugin_engine_history_excludes_current_user_message(monkeypatch):
    class FakeDatabase:
        @staticmethod
        def get_session_messages(_session_id, limit):
            return [
                _message("user", "能详细说一下嘛"),
                _message("assistant", "我找到这些相关结果：新闻 A"),
                _message("user", "帮我找找伊能静的新闻"),
            ]

    class FakeDatabaseManager:
        def __enter__(self):
            return FakeDatabase()

        def __exit__(self, *_args):
            return False

    monkeypatch.setattr(
        plugin_engine_module,
        "DatabaseManager",
        FakeDatabaseManager,
    )

    history = EmotionalChatEngineWithPlugins._recent_history_text(
        "session",
        exclude_current="能详细说一下嘛",
    )

    assert "我找到这些相关结果：新闻 A" in history
    assert "帮我找找伊能静的新闻" in history
    assert history.count("能详细说一下嘛") == 0


@pytest.mark.asyncio
async def test_contextual_follow_up_skips_rag_and_uses_previous_tool_reply(
    monkeypatch,
):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = True
    service.rag_service = _FakeRagIntegration()
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()
    captured_messages = []

    async def recent_messages(_session_id, limit=5):
        return []

    async def conversation_history(_session_id, limit=8):
        return [
            {"role": "user", "content": "帮我找找伊能静的新闻"},
            {
                "role": "assistant",
                "content": "我找到这些相关结果：伊能静回应《后会友期》争议",
            },
        ]

    async def persist_turn(**_kwargs):
        return None

    async def stream_tokens(messages, **_kwargs):
        captured_messages.extend(messages)
        yield "可以，我继续解释上一条新闻。"

    monkeypatch.setattr(
        "backend.services.chat_service.runtime_skill_service",
        FakeRuntimeSkills(),
    )
    service._get_recent_user_messages = recent_messages
    service._get_conversation_history = conversation_history
    service._persist_stream_turn = persist_turn
    service._stream_model_tokens = stream_tokens

    events = [
        event
        async for event in service.stream_chat(
            ChatRequest(
                message="能详细说一下嘛",
                user_id="alice",
                session_id="context-session",
            )
        )
    ]

    assert service.rag_service.should_use_calls == 0
    assert service.rag_service.rag_service.search_calls == 0
    assert "我找到这些相关结果" in captured_messages[0]["content"]
    assert "指代型追问" in captured_messages[0]["content"]
    assert events[-1]["type"] == "done"


def test_serper_fallback_keeps_query_summary_and_link():
    engine = EmotionalChatEngineWithPlugins.__new__(
        EmotionalChatEngineWithPlugins
    )

    response = engine._generate_response_from_plugin_result(
        "web_search_serper",
        {
            "query": "伊能静 新闻",
            "results": [
                {
                    "title": "伊能静回应争议",
                    "snippet": "她在直播中回应了相关讨论。",
                    "link": "https://example.com/news/1",
                }
            ],
        },
        "能详细说一下嘛",
    )

    assert "伊能静 新闻" in response
    assert "她在直播中回应了相关讨论" in response
    assert "https://example.com/news/1" in response
