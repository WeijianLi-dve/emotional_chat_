"""GitHub OAuth SSO state, exchange, account linking, and one-time login codes."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy import func

from backend.database import DatabaseManager, SSOLoginCode, User
from config import Config


PROVIDER = "github"
STATE_MINUTES = 10
LOGIN_CODE_MINUTES = 2

# SSO state 是签名 JWT，用于防 CSRF 并携带 return_to。
# GitHub 只做身份验证；账号必须已存在且角色为管理员。
# 一次性 login code 两分钟过期，兑换后立即标记 used。


def github_enabled() -> bool:
    return bool(
        Config.GITHUB_CLIENT_ID
        and Config.GITHUB_CLIENT_SECRET
        and Config.GITHUB_REDIRECT_URI
        and Config.GITHUB_REDIRECT_URI.rstrip("/").endswith(
            "/auth/sso/github/callback"
        )
    )


def _jwt_secret() -> str:
    return Config.JWT_SECRET_KEY


def create_state(return_to: str = "/dashboard") -> str:
    safe_return = (
        return_to
        if return_to.startswith("/")
        and not return_to.startswith("//")
        and "\\" not in return_to
        else "/dashboard"
    )
    now = datetime.now(timezone.utc)
    payload = {
        "type": "sso_state",
        "provider": PROVIDER,
        "return_to": safe_return,
        "nonce": secrets.token_urlsafe(16),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=STATE_MINUTES)).timestamp()),
        "iss": Config.JWT_ISSUER,
        "aud": Config.JWT_AUDIENCE,
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=Config.JWT_ALGORITHM)


def decode_state(state: str) -> Dict[str, Any]:
    payload = jwt.decode(
        state,
        _jwt_secret(),
        algorithms=[Config.JWT_ALGORITHM],
        issuer=Config.JWT_ISSUER,
        audience=Config.JWT_AUDIENCE,
    )
    if payload.get("type") != "sso_state" or payload.get("provider") != PROVIDER:
        raise ValueError("SSO state 无效")
    return payload


def github_authorize_url(state: str) -> str:
    query = urlencode(
        {
            "client_id": Config.GITHUB_CLIENT_ID,
            "redirect_uri": Config.GITHUB_REDIRECT_URI,
            "scope": "read:user user:email",
            "state": state,
            "allow_signup": "false",
        }
    )
    return f"https://github.com/login/oauth/authorize?{query}"


async def exchange_github_code(code: str) -> Dict[str, Any]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        token_response = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": Config.GITHUB_CLIENT_ID,
                "client_secret": Config.GITHUB_CLIENT_SECRET,
                "code": code,
                "redirect_uri": Config.GITHUB_REDIRECT_URI,
            },
        )
        token_response.raise_for_status()
        token_payload = token_response.json()
        access_token = token_payload.get("access_token")
        if not access_token:
            raise ValueError("GitHub 未返回访问令牌")

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        profile_response = await client.get("https://api.github.com/user", headers=headers)
        profile_response.raise_for_status()
        profile = profile_response.json()

        verified_email = profile.get("email")
        if not verified_email:
            emails_response = await client.get(
                "https://api.github.com/user/emails",
                headers=headers,
            )
            emails_response.raise_for_status()
            for item in emails_response.json():
                if item.get("primary") and item.get("verified"):
                    verified_email = item.get("email")
                    break
        if not verified_email:
            raise ValueError("GitHub 账号没有可用的已验证邮箱")

        return {
            "subject": str(profile.get("id")),
            "username": profile.get("login"),
            "email": verified_email,
        }


def resolve_admin_user(profile: Dict[str, Any]) -> str:
    subject = str(profile["subject"])
    email = str(profile["email"]).strip().lower()
    with DatabaseManager() as db:
        user = (
            db.db.query(User)
            .filter(
                User.sso_provider == PROVIDER,
                User.sso_subject == subject,
            )
            .first()
        )
        if not user:
            user = (
                db.db.query(User)
                .filter(
                    func.lower(User.email) == email,
                    User.email_verified == True,
                    User.is_active == True,
                    User.role.in_(("admin", "super_admin")),
                )
                .first()
            )
        if not user:
            raise LookupError("没有可关联的管理员账号，请先绑定已验证邮箱")
        user.sso_provider = PROVIDER
        user.sso_subject = subject
        user.sso_email = email
        db.db.commit()
        return user.user_id


def issue_login_code(user_id: str) -> str:
    code = secrets.token_urlsafe(32)
    code_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()
    with DatabaseManager() as db:
        db.db.add(
            SSOLoginCode(
                code_hash=code_hash,
                user_id=user_id,
                provider=PROVIDER,
                expires_at=datetime.utcnow()
                + timedelta(minutes=LOGIN_CODE_MINUTES),
            )
        )
        db.db.commit()
    return code


def consume_login_code(code: str) -> Optional[str]:
    code_hash = hashlib.sha256((code or "").encode("utf-8")).hexdigest()
    now = datetime.utcnow()
    with DatabaseManager() as db:
        record = (
            db.db.query(SSOLoginCode)
            .filter(
                SSOLoginCode.code_hash == code_hash,
                SSOLoginCode.used_at.is_(None),
                SSOLoginCode.expires_at >= now,
            )
            .first()
        )
        if not record:
            return None
        user = (
            db.db.query(User)
            .filter(User.user_id == record.user_id, User.is_active == True)
            .first()
        )
        if not user or user.role not in {"admin", "super_admin"}:
            return None
        record.used_at = now
        db.db.commit()
        return user.user_id
