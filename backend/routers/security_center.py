"""MFA enrollment and GitHub SSO endpoints."""

from __future__ import annotations

from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic.v1 import BaseModel, Field
from sqlalchemy.orm import Session

from backend.auth.access import get_current_user
from backend.auth.mfa import (
    build_totp_uri,
    generate_recovery_codes,
    generate_totp_secret,
    protect_mfa_value,
    recovery_hashes_from_json,
    recovery_hashes_to_json,
    reveal_mfa_value,
)
from backend.auth.security import create_access_token, verify_password
from backend.auth.router import _set_refresh_cookie
from backend.auth.service import serialize_user, verify_user_mfa
from backend.auth.sso import (
    consume_login_code,
    create_state,
    decode_state,
    exchange_github_code,
    github_authorize_url,
    github_enabled,
    issue_login_code,
    resolve_admin_user,
)
from backend.auth.token_service import create_refresh_token
from backend.database import DatabaseManager, User, get_db
from config import Config


router = APIRouter(prefix="/auth", tags=["账户安全"])

# MFA 使用 RFC 6238 TOTP，secret 和恢复码哈希均使用独立 MFA 加密密钥。
# SSO callback 只签发短时一次性 code，浏览器再交换 Access/Refresh Token，
# 避免把长期 JWT 放在回调 URL 中。


class MFAEnableRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=32)


class MFADisableRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)
    code: str = Field(..., min_length=6, max_length=32)


class SSOExchangeRequest(BaseModel):
    code: str = Field(..., min_length=20, max_length=200)


def _token_response(user: User, response: Response) -> dict:
    refresh_token, refresh_expires = create_refresh_token(user.user_id)
    _set_refresh_cookie(response, refresh_token)
    return {
        "access_token": create_access_token(
            user_id=user.user_id,
            username=user.username,
            role=user.role or "user",
            auth_epoch=int(user.auth_epoch or 1),
        ),
        "refresh_expires_at": refresh_expires.isoformat(),
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@router.get("/mfa/status")
async def get_mfa_status(request: Request, db: Session = Depends(get_db)):
    user_id = get_current_user(request)["user_id"]
    user = db.query(User).filter(User.user_id == user_id).first()
    hashes = recovery_hashes_from_json(
        reveal_mfa_value(user.mfa_recovery_codes)
    )
    return {
        "enabled": bool(user.mfa_enabled),
        "recovery_codes_remaining": len(hashes) if user.mfa_enabled else 0,
        "issuer": Config.MFA_ISSUER,
    }


@router.post("/mfa/setup")
async def setup_mfa(request: Request, db: Session = Depends(get_db)):
    user_id = get_current_user(request)["user_id"]
    user = db.query(User).filter(User.user_id == user_id).first()
    if user.mfa_enabled:
        raise HTTPException(status_code=409, detail="MFA 已启用")
    secret = generate_totp_secret()
    user.mfa_secret = protect_mfa_value(secret)
    user.mfa_recovery_codes = None
    db.commit()
    return {
        "secret": secret,
        "otpauth_uri": build_totp_uri(secret, user.username),
        "issuer": Config.MFA_ISSUER,
        "digits": 6,
        "period": 30,
    }


@router.post("/mfa/enable")
async def enable_mfa(
    payload: MFAEnableRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    user_id = get_current_user(request)["user_id"]
    user = db.query(User).filter(User.user_id == user_id).first()
    if user.mfa_enabled:
        raise HTTPException(status_code=409, detail="MFA 已启用")
    secret = reveal_mfa_value(user.mfa_secret)
    if not secret:
        raise HTTPException(status_code=409, detail="请先开始 MFA 设置")

    user.mfa_enabled = True
    if not verify_user_mfa(db, user, payload.code):
        user.mfa_enabled = False
        db.commit()
        raise HTTPException(status_code=422, detail="动态验证码不正确")

    plain_codes, hashes = generate_recovery_codes()
    user.mfa_recovery_codes = protect_mfa_value(
        recovery_hashes_to_json(hashes)
    )
    db.commit()
    return {
        "message": "MFA 已启用，请妥善保存恢复码",
        "recovery_codes": plain_codes,
    }


@router.post("/mfa/disable")
async def disable_mfa(
    payload: MFADisableRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    user_id = get_current_user(request)["user_id"]
    user = db.query(User).filter(User.user_id == user_id).first()
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=403, detail="密码验证失败")
    if not user.mfa_enabled or not verify_user_mfa(db, user, payload.code):
        raise HTTPException(status_code=422, detail="动态验证码不正确")
    user.mfa_enabled = False
    user.mfa_secret = None
    user.mfa_recovery_codes = None
    db.commit()
    return {"message": "MFA 已关闭"}


@router.get("/sso/providers")
async def list_sso_providers():
    return {
        "providers": [
            {
                "id": "github",
                "name": "GitHub",
                "enabled": github_enabled(),
            }
        ]
    }


@router.get("/sso/github/start")
async def start_github_sso(
    return_to: str = Query("/dashboard", max_length=200),
):
    if not github_enabled():
        raise HTTPException(status_code=503, detail="GitHub SSO 尚未配置")
    state = create_state(return_to)
    return RedirectResponse(github_authorize_url(state))


@router.get("/sso/github/callback")
async def github_sso_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
):
    login_url = f"{Config.MANAGE_FRONTEND_URL}/login"
    if error or not code or not state:
        return RedirectResponse(f"{login_url}?sso_error=oauth_denied")
    try:
        state_payload = decode_state(state)
        profile = await exchange_github_code(code)
        user_id = resolve_admin_user(profile)
        one_time_code = issue_login_code(user_id)
        return_to = state_payload.get("return_to") or "/dashboard"
        target = (
            f"{Config.MANAGE_FRONTEND_URL}/sso/callback"
            f"?code={quote(one_time_code)}&return_to={quote(return_to)}"
        )
        return RedirectResponse(target)
    except Exception:
        return RedirectResponse(f"{login_url}?sso_error=account_not_linked")


@router.post("/sso/exchange")
async def exchange_sso_login(
    payload: SSOExchangeRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    user_id = consume_login_code(payload.code)
    if not user_id:
        raise HTTPException(status_code=401, detail="SSO 登录码无效或已过期")
    user = db.query(User).filter(User.user_id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="账号不可用")
    return _token_response(user, response)
