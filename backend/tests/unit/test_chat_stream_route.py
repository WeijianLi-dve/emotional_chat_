"""The HTTP SSE route must always use the safe ChatService pipeline."""

import pytest
from starlette.requests import Request

from backend.database import create_tables
from backend.routers import chat as chat_router_module


class FakeChatService:
    def __init__(self):
        self.requests = []

    async def stream_chat(self, request):
        self.requests.append(request)
        yield {"type": "token", "content": "安全"}
        yield {
            "type": "done",
            "session_id": request.session_id,
            "emotion": "neutral",
            "suggestions": [],
            "context": {},
        }


@pytest.mark.asyncio
async def test_stream_route_always_delegates_to_chat_service(monkeypatch):
    create_tables()
    service = FakeChatService()
    monkeypatch.setattr(chat_router_module, "chat_service", service)
    monkeypatch.setattr(
        chat_router_module,
        "require_user_scope",
        lambda _request, _user_id: "alice",
    )
    monkeypatch.setattr(
        chat_router_module,
        "require_session_owner_if_exists",
        lambda _request, _session_id: None,
    )
    request = Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/chat/stream",
            "headers": [],
        }
    )
    request.state.current_user = {
        "user_id": "alice",
        "username": "alice",
        "role": "user",
    }

    response = await chat_router_module.chat_stream(
        request=request,
        message="你好",
        session_id="safe-session",
        user_id="alice",
        url_contents=None,
        deep_thinking="false",
        latitude=None,
        longitude=None,
        model_strategy="balanced",
        incognito=False,
        conversation_mode="listen",
        use_long_term_memory="true",
        excluded_memory_ids="[]",
        resume_partial="",
        files=[],
    )
    chunks = []
    async for chunk in response.body_iterator:
        chunks.append(chunk)
    body = "".join(chunks)

    assert len(service.requests) == 1
    assert '"type": "token"' in body
    assert "data: [DONE]" in body
