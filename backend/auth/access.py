"""Request-scoped authorization helpers."""

import re
from typing import Any, Dict, Optional

from fastapi import HTTPException, Request

from backend.database import ChatSession, DatabaseManager
from backend.auth.rate_limit_service import auth_rate_limit_service
from config import Config


USER_SCOPED_PATHS = (
    re.compile(r"^/chat/users/([^/]+)"),
    re.compile(r"^/memory/users/([^/]+)"),
    re.compile(r"^/api/personalization/(?:config|preview|feedback)/([^/]+)"),
    re.compile(r"^/api/emotion/(?:trend|report|profile)/([^/]+)"),
    re.compile(r"^/enhanced-chat/users/([^/]+)"),
    re.compile(r"^/agent/(?:history|memory)/([^/]+)"),
)
SESSION_PATHS = (
    re.compile(r"^/(?:chat|enhanced-chat)/sessions/([^/]+)"),
    re.compile(r"^/feedback/session/([^/]+)"),
)

# 这里的函数是后端权限的真实边界，前端菜单和按钮只负责交互提示。
# require_roles 校验角色，require_user_scope 校验用户归属，
# enforce_path_scope 在 JWT 中间件阶段阻止路径参数越权。


def get_current_user(request: Request) -> Dict[str, Any]:
    user = getattr(request.state, "current_user", None)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    return user


def get_current_user_id(request: Request) -> str:
    return get_current_user(request)["user_id"]


def require_roles(request: Request, *allowed_roles: str) -> Dict[str, Any]:
    user = get_current_user(request)
    if user.get("role") not in set(allowed_roles):
        raise HTTPException(status_code=403, detail="权限不足")
    return user


def require_user_scope(request: Request, claimed_user_id: Optional[str]) -> str:
    current_user_id = get_current_user_id(request)
    if claimed_user_id and claimed_user_id != current_user_id:
        raise HTTPException(status_code=403, detail="无权访问其他用户的数据")
    return current_user_id


def enforce_user_rate_limit(
    request: Request,
    *,
    action: str,
    max_attempts: Optional[int] = None,
    window_seconds: int = 60,
) -> str:
    user_id = get_current_user_id(request)
    key = f"{action}:{user_id}"
    if auth_rate_limit_service.is_limited(
        key,
        max_attempts=max_attempts or Config.CHAT_RATE_LIMIT_PER_MINUTE,
        window_seconds=window_seconds,
    ):
        raise HTTPException(status_code=429, detail="请求过于频繁，请稍后重试")
    auth_rate_limit_service.record_failure(
        key,
        window_seconds=window_seconds,
    )
    return user_id


def require_session_owner(request: Request, session_id: str) -> str:
    current_user_id = get_current_user_id(request)
    with DatabaseManager() as db:
        session = db.db.query(ChatSession).filter(
            ChatSession.session_id == session_id
        ).first()
    if not session or session.user_id != current_user_id:
        raise HTTPException(status_code=404, detail="会话不存在")
    return current_user_id


def require_session_owner_if_exists(request: Request, session_id: Optional[str]) -> None:
    """Reject another user's session while allowing a new explicit UUID."""
    if not session_id:
        return
    current_user_id = get_current_user_id(request)
    with DatabaseManager() as db:
        session = db.db.query(ChatSession).filter(
            ChatSession.session_id == session_id
        ).first()
    if session and session.user_id != current_user_id:
        raise HTTPException(status_code=404, detail="会话不存在")


def enforce_path_scope(path: str, user: Dict[str, Any]) -> None:
    """Reject path-level access to another user's resources."""
    current_user_id = user["user_id"]
    for pattern in USER_SCOPED_PATHS:
        match = pattern.match(path)
        if match and match.group(1) != current_user_id:
            raise HTTPException(status_code=403, detail="无权访问其他用户的数据")

    for pattern in SESSION_PATHS:
        match = pattern.match(path)
        if not match or match.group(1) == "batch-delete":
            continue
        with DatabaseManager() as db:
            session = db.db.query(ChatSession).filter(
                ChatSession.session_id == match.group(1)
            ).first()
        if not session or session.user_id != current_user_id:
            raise HTTPException(status_code=404, detail="会话不存在")
