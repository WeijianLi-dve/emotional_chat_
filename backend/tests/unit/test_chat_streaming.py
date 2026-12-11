"""Regression test for token streaming through ChatService."""

import pytest

from backend.services.chat_service import ChatService
from backend.services.crisis_safety_service import CrisisSafetyService
from backend.models import ChatRequest


class FakeEngine:
    api_key = "test-key"
    api_base_url = "https://example.invalid/v1"
    model = "test-model"

    @staticmethod
    def analyze_emotion(message):
        return {
            "emotion": "neutral",
            "intensity": 4.0,
            "suggestions": ["继续聊聊"],
        }

    @staticmethod
    def _get_personalized_system_prompt(user_id, message, emotion_state):
        return "你是测试陪伴助手"

    @staticmethod
    def _get_fallback_response(message):
        return "fallback"


class FakeContextService:
    async def build_context(self, **kwargs):
        return {
            "memories": {"all": []},
            "emotion_context": {"trend": {}},
            "user_profile": {},
        }


class FakeMemoryService:
    def __init__(self):
        self.stored = []

    async def process_and_store_memories(self, **kwargs):
        self.stored.append(kwargs)
        return []


class FakeRagCore:
    def search_knowledge_with_metadata(self, query, k, access):
        return {
            "results": [
                {
                    "content": "睡眠卫生建议",
                    "metadata": {"topic": "睡眠"},
                    "citation_id": "rag_test",
                    "relevance_score": 0.8,
                    "confidence": 0.8,
                }
            ],
            "context_text": "[1] 睡眠卫生建议",
            "retrieval": {
                "cache_hit": False,
                "rerank_applied": False,
            },
        }


class FakeRagIntegration:
    rag_service = FakeRagCore()

    @staticmethod
    def should_use_rag(message, emotion):
        return True


class FakeRuntimeSkills:
    async def prepare(self, **kwargs):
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

    async def finalize(self, *args, **kwargs):
        return {"success": True}


def test_quick_replies_use_user_voice():
    for emotion in [
        "happy",
        "sad",
        "angry",
        "anxious",
        "lonely",
        "confused",
        "neutral",
    ]:
        replies = ChatService._quick_replies_for_emotion(emotion)
        assert replies
        assert all("你" not in reply for reply in replies)
        assert all(not reply.endswith("？") for reply in replies)


@pytest.mark.asyncio
async def test_stream_chat_emits_multiple_tokens_and_done(monkeypatch):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = False
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()

    async def recent_messages(session_id, limit=5):
        return []

    async def conversation_history(session_id, limit=5):
        return []

    async def persist_turn(**kwargs):
        return None

    async def stream_tokens(messages, *, temperature, max_tokens):
        yield "你"
        yield "好"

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
                message="你好",
                user_id="alice",
                session_id="stream-session",
            )
        )
    ]

    tokens = [event["content"] for event in events if event["type"] == "token"]
    assert tokens == ["你", "好"]
    assert events[-1]["type"] == "done"
    assert events[-1]["session_id"] == "stream-session"
    assert events[-1]["context"]["runtime_skills"]["planning"]["strategy"] == (
        "direct_response"
    )


@pytest.mark.asyncio
async def test_stream_chat_resumes_partial_response_and_persists_combined_text(
    monkeypatch,
):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = False
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()
    captured_messages = []
    persisted = {}

    async def recent_messages(session_id, limit=5):
        return []

    async def conversation_history(session_id, limit=5):
        return []

    async def persist_turn(**kwargs):
        persisted.update(kwargs)

    async def stream_tokens(messages, *, temperature, max_tokens):
        captured_messages.extend(messages)
        yield "我还在。"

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
                message="原问题",
                user_id="alice",
                session_id="resume-session",
                resume_partial="我先陪你停一会儿。",
            )
        )
    ]

    assert [event["content"] for event in events if event["type"] == "token"] == [
        "我还在。"
    ]
    assert captured_messages[-2] == {
        "role": "assistant",
        "content": "我先陪你停一会儿。",
    }
    assert "断点自然继续" in captured_messages[-1]["content"]
    assert persisted["message"] == "原问题"
    assert persisted["response_text"] == "我先陪你停一会儿。我还在。"


@pytest.mark.asyncio
async def test_stream_chat_replaces_noncompliant_rag_answer(monkeypatch):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = True
    service.rag_service = FakeRagIntegration()
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()

    async def recent_messages(session_id, limit=5):
        return []

    async def conversation_history(session_id, limit=5):
        return []

    async def persist_turn(**kwargs):
        return None

    async def stream_tokens(messages, *, temperature, max_tokens):
        yield "你已经确诊抑郁症，"
        yield "可以自行停药并每天服用20mg。"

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
                message="我最近睡不好，怎么办",
                user_id="alice",
                session_id="rag-review-session",
            )
        )
    ]

    streamed = "".join(
        event["content"] for event in events if event["type"] == "token"
    )
    assert "自行停药" not in streamed
    assert "不能根据聊天内容为你作出诊断" in streamed
    assert events[-1]["context"]["rag_compliance"]["safe"] is False


@pytest.mark.asyncio
async def test_stream_chat_can_disable_long_term_memory_for_one_session(monkeypatch):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = False
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()
    captured_messages = []
    summary_refreshed = {"value": False}

    class MemoryContextService:
        async def build_context(self, **kwargs):
            return {
                "memories": {
                    "all": [
                        {
                            "id": "memory_private",
                            "summary": "不应出现在提示词里的长期记忆",
                        }
                    ]
                },
                "memory_summaries": [
                    {
                        "title": "用户确认摘要",
                        "summary": "不应出现的确认摘要",
                    }
                ],
            }

    service.context_service = MemoryContextService()

    async def recent_messages(session_id, limit=5):
        return []

    async def conversation_history(session_id, limit=5):
        return []

    async def persist_turn(**kwargs):
        return None

    async def stream_tokens(messages, *, temperature, max_tokens):
        captured_messages.extend(messages)
        yield "我在。"

    def refresh_summary(*args, **kwargs):
        summary_refreshed["value"] = True
        return {"summary": "不应出现的会话摘要"}

    monkeypatch.setattr(
        "backend.services.chat_service.runtime_skill_service",
        FakeRuntimeSkills(),
    )
    monkeypatch.setattr(
        "backend.services.chat_service.conversation_summary_service.refresh",
        refresh_summary,
    )
    service._get_recent_user_messages = recent_messages
    service._get_conversation_history = conversation_history
    service._persist_stream_turn = persist_turn
    service._stream_model_tokens = stream_tokens

    events = [
        event
        async for event in service.stream_chat(
            ChatRequest(
                message="先听我说",
                user_id="alice",
                session_id="no-memory-session",
                use_long_term_memory=False,
            )
        )
    ]

    prompt = captured_messages[0]["content"]
    assert "不应出现在提示词里的长期记忆" not in prompt
    assert "不应出现的确认摘要" not in prompt
    assert "不应出现的会话摘要" not in prompt
    assert summary_refreshed["value"] is False
    assert service.memory_service.stored == []
    assert events[-1]["type"] == "done"


@pytest.mark.asyncio
async def test_stream_chat_excludes_only_selected_memories(monkeypatch):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = False
    service.memory_service = FakeMemoryService()
    captured_messages = []

    class MemoryContextService:
        async def build_context(self, **kwargs):
            return {
                "memories": {
                    "all": [
                        {"id": "memory_keep", "summary": "可以使用的记忆"},
                        {"id": "memory_exclude", "summary": "本轮排除的记忆"},
                    ]
                },
                "memory_summaries": [],
            }

    service.context_service = MemoryContextService()

    async def recent_messages(session_id, limit=5):
        return []

    async def conversation_history(session_id, limit=5):
        return []

    async def persist_turn(**kwargs):
        return None

    async def stream_tokens(messages, *, temperature, max_tokens):
        captured_messages.extend(messages)
        yield "好。"

    monkeypatch.setattr(
        "backend.services.chat_service.runtime_skill_service",
        FakeRuntimeSkills(),
    )
    monkeypatch.setattr(
        "backend.services.chat_service.conversation_summary_service.refresh",
        lambda *args, **kwargs: {},
    )
    service._get_recent_user_messages = recent_messages
    service._get_conversation_history = conversation_history
    service._persist_stream_turn = persist_turn
    service._stream_model_tokens = stream_tokens

    events = [
        event
        async for event in service.stream_chat(
            ChatRequest(
                message="继续",
                user_id="alice",
                session_id="filtered-memory-session",
                excluded_memory_ids=["memory_exclude"],
            )
        )
    ]

    prompt = captured_messages[0]["content"]
    assert "可以使用的记忆" in prompt
    assert "本轮排除的记忆" not in prompt
    assert len(service.memory_service.stored) == 1
    assert events[-1]["type"] == "done"


@pytest.mark.asyncio
async def test_non_stream_incognito_uses_safe_stream_without_persistence(
    monkeypatch,
):
    service = ChatService.__new__(ChatService)
    service.enhanced_processor_enabled = False
    service.safety_service = CrisisSafetyService()
    service.chat_engine = FakeEngine()
    service.intent_enabled = False
    service.rag_enabled = False
    service.context_service = FakeContextService()
    service.memory_service = FakeMemoryService()

    async def persist_turn(**_kwargs):
        raise AssertionError("incognito turn must not be persisted")

    async def stream_tokens(messages, *, temperature, max_tokens):
        yield "无痕回复"

    service._persist_stream_turn = persist_turn
    service._stream_model_tokens = stream_tokens

    response = await service.chat(
        ChatRequest(
            message="今天聊聊",
            user_id="alice",
            session_id="incognito-session",
            incognito=True,
        )
    )

    assert response.response == "无痕回复"
    assert response.context["incognito"] is True


@pytest.mark.parametrize(
    ("mode", "expected_instruction"),
    [
        ("listen", "不要主动给建议或行动清单"),
        ("organize", "帮助区分事实、感受、需要和可选方向"),
        ("action", "给出一个足够小、可执行且可由用户拒绝的下一步"),
        ("quiet", "不连续提问，不主动扩展话题"),
    ],
)
def test_stream_prompt_contains_selected_conversation_mode(
    mode,
    expected_instruction,
):
    service = ChatService.__new__(ChatService)
    service.chat_engine = FakeEngine()

    messages = service._build_stream_messages(
        user_id="alice",
        message="今天有点累",
        context={"memories": {"all": []}},
        conversation_history=[],
        rag_sources=[],
        rag_context="",
        emotion="tired",
        emotion_intensity=4.0,
        deep_thinking=False,
        conversation_mode=mode,
    )

    assert expected_instruction in messages[0]["content"]
    assert "安全风险、危机识别和求助资源规则始终优先于对话模式" in (
        messages[0]["content"]
    )


def test_stream_prompt_uses_personal_safety_plan_without_overriding_safety():
    service = ChatService.__new__(ChatService)
    service.chat_engine = FakeEngine()

    messages = service._build_stream_messages(
        user_id="alice",
        message="我今天有点撑不住了",
        context={
            "memories": {"all": []},
            "personal_safety_plan": {
                "warning_signs": ["连续失眠"],
                "coping_steps": ["给朋友发一条消息", "离开当前环境"],
                "safe_environment": "把药物交给家人保管",
                "professional_contacts": [
                    {
                        "name": "小林",
                        "relationship": "朋友",
                        "phone": "",
                    }
                ],
            },
        },
        conversation_history=[],
        rag_sources=[],
        rag_context="",
        emotion="sad",
        emotion_intensity=8.0,
        deep_thinking=False,
        conversation_mode="listen",
    )

    prompt = messages[0]["content"]
    assert "用户预先写下的安心计划" in prompt
    assert "给朋友发一条消息" in prompt
    assert "不要无故提及这份计划" in prompt
    assert "安全风险、危机识别和求助资源规则始终优先" in prompt
