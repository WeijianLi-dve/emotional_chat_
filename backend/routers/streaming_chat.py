"""Authenticated SSE alias for the canonical safe chat stream."""

import json
from datetime import datetime

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from backend.auth.access import (
    require_roles,
    require_session_owner_if_exists,
    require_user_scope,
)
from backend.models import ChatRequest
from backend.routers.chat import chat_service


router = APIRouter(prefix="/streaming", tags=["流式聊天"])


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


async def _stream_chat(payload: ChatRequest, request: Request):
    payload.user_id = require_user_scope(request, payload.user_id)
    require_session_owner_if_exists(request, payload.session_id)

    async def generate():
        yield _sse({"type": "start", "timestamp": datetime.utcnow().isoformat()})
        async for event in chat_service.stream_chat(payload):
            yield _sse(event)
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/chat")
async def streaming_chat(payload: ChatRequest, request: Request):
    return await _stream_chat(payload, request)


@router.post("/chat/with-metadata")
async def streaming_chat_with_metadata(payload: ChatRequest, request: Request):
    return await _stream_chat(payload, request)


@router.get("/status")
async def get_streaming_status():
    return {
        "status": "active",
        "protocol": "SSE",
        "token_streaming": True,
        "safety_pipeline": True,
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.post("/test")
async def test_streaming(request: Request):
    require_roles(request, "admin", "super_admin")

    async def test_stream():
        for message in ("连接成功", "安全检查已启用", "逐 token 流式通道正常"):
            yield _sse({"type": "token", "content": f"{message}\n"})
        yield _sse({"type": "done", "session_id": "stream-test"})
        yield "data: [DONE]\n\n"

    return StreamingResponse(test_stream(), media_type="text/event-stream")


@router.get("/")
async def streaming_info():
    return {
        "service": "safe-streaming-chat",
        "endpoints": {
            "POST /streaming/chat": "SSE chat stream",
            "POST /streaming/chat/with-metadata": "SSE chat stream",
            "GET /streaming/status": "streaming capability",
        },
    }
