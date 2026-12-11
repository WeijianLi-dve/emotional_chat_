"""User creation and authentication service."""

import re
import uuid
from typing import Any, Dict, Optional

import httpx
from sqlalchemy import func
from sqlalchemy.orm import Session

from config import Config
from backend.auth.mfa import (
    recovery_hashes_from_json,
    recovery_hashes_to_json,
    protect_mfa_value,
    reveal_mfa_value,
    verify_and_consume_recovery_code,
    verify_totp,
)
from backend.auth.security import hash_password, verify_password
from backend.database import User


USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{3,32}$")
VALID_ROLES = {"user", "admin", "super_admin"}


def normalize_username(username: str) -> str:
    value = username.strip()
    if not USERNAME_PATTERN.fullmatch(value):
        raise ValueError("用户名需为 3-32 位字母、数字、点、下划线或短横线")
    return value


def validate_password(password: str) -> None:
    if len(password) < 8:
        raise ValueError("密码至少需要 8 个字符")
    if len(password) > 128:
        raise ValueError("密码不能超过 128 个字符")


def get_user_by_username(db: Session, username: str) -> Optional[User]:
    return (
        db.query(User)
        .filter(func.lower(User.username) == username.strip().lower())
        .first()
    )


def serialize_user(user: User) -> Dict[str, Any]:
    return {
        "user_id": user.user_id,
        "username": user.username,
        "role": user.role or "user",
        "is_active": bool(user.is_active),
        "email": user.email,
        "phone": user.phone,
        "email_verified": bool(user.email_verified),
        "phone_verified": bool(user.phone_verified),
        "mfa_enabled": bool(user.mfa_enabled),
        "sso_provider": user.sso_provider,
    }


def create_user(
    db: Session,
    *,
    username: str,
    password: str,
    role: str = "user",
    user_id: Optional[str] = None,
) -> User:
    username = normalize_username(username)
    validate_password(password)
    if role not in VALID_ROLES:
        raise ValueError("无效的用户角色")
    if get_user_by_username(db, username):
        raise ValueError("用户名已存在")

    user = User(
        user_id=user_id or f"user_{uuid.uuid4().hex}",
        username=username,
        password_hash=hash_password(password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def get_or_create_wechat_user(db: Session, openid: str) -> User:
    """Resolve a mini-program OpenID to one personal Xinyu account."""
    normalized = str(openid or "").strip()
    if not normalized:
        raise ValueError("微信登录标识无效")
    user = (
        db.query(User)
        .filter(
            User.sso_provider == "wechat_mini",
            User.sso_subject == normalized,
        )
        .first()
    )
    if user:
        if not user.is_active:
            raise ValueError("账号已停用")
        return user

    suffix = normalized[-12:]
    username = f"wx_{suffix}"
    while get_user_by_username(db, username):
        username = f"wx_{suffix}_{uuid.uuid4().hex[:4]}"
    user = User(
        user_id=f"user_{uuid.uuid4().hex}",
        username=username,
        password_hash=hash_password(uuid.uuid4().hex),
        role="user",
        is_active=True,
        sso_provider="wechat_mini",
        sso_subject=normalized,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


async def resolve_wechat_openid(code: str) -> str:
    """Exchange a mini-program login code for the stable OpenID."""
    if not Config.WECHAT_MINI_APP_ID or not Config.WECHAT_MINI_APP_SECRET:
        raise RuntimeError("微信一键登录尚未配置，请继续使用账号密码登录")
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            exchange = await client.get(
                "https://api.weixin.qq.com/sns/jscode2session",
                params={
                    "appid": Config.WECHAT_MINI_APP_ID,
                    "secret": Config.WECHAT_MINI_APP_SECRET,
                    "js_code": code,
                    "grant_type": "authorization_code",
                },
            )
            exchange.raise_for_status()
            data = exchange.json()
    except Exception as exc:
        raise RuntimeError("微信登录服务暂时不可用，请使用账号密码登录") from exc
    openid = str(data.get("openid") or "").strip()
    if not openid:
        raise ValueError("微信登录凭证无效，请重新尝试")
    return openid


def authenticate_user(db: Session, username: str, password: str) -> Optional[User]:
    user = get_user_by_username(db, username)
    if not user or not user.is_active:
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user


def verify_user_mfa(db: Session, user: User, code: str) -> bool:
    """Verify TOTP or consume one recovery code for an MFA-enabled user."""
    if not user.mfa_enabled:
        return True
    normalized = "".join(ch for ch in str(code or "") if ch.isdigit())
    secret = reveal_mfa_value(user.mfa_secret)
    if secret and verify_totp(secret, normalized):
        return True

    encrypted_hashes = reveal_mfa_value(user.mfa_recovery_codes)
    hashes = recovery_hashes_from_json(encrypted_hashes)
    matched, remaining = verify_and_consume_recovery_code(code, hashes)
    if not matched:
        return False
    user.mfa_recovery_codes = protect_mfa_value(
        recovery_hashes_to_json(remaining)
    )
    db.commit()
    return True
