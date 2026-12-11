"""User-facing privacy, consent, export, and account deletion APIs."""

import asyncio
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic.v1 import BaseModel, Field

from backend.auth.access import get_current_user, require_roles
from backend.auth.rate_limit_service import auth_rate_limit_service
from backend.auth.service import resolve_wechat_openid
from backend.database import DatabaseManager, User
from backend.services.privacy_service import privacy_service


router = APIRouter(prefix="/privacy", tags=["隐私与数据"])

# 用户隐私接口：导出、授权记录、账号注销和管理员附件清理。
# 导出/删除范围必须和 PrivacyService 中的用户域表清单保持一致。


class ConsentRecordRequest(BaseModel):
    consent_type: str = Field(..., min_length=1, max_length=80)
    version: str = Field(..., min_length=1, max_length=30)
    granted: bool
    metadata: Optional[Dict[str, Any]] = None


class AccountDeleteRequest(BaseModel):
    password: Optional[str] = Field(None, max_length=128)
    wechat_code: Optional[str] = Field(None, max_length=512)
    confirm_username: str = Field(..., min_length=1, max_length=100)


@router.get("/export")
async def export_current_user_data(request: Request):
    user = get_current_user(request)
    try:
        data = await asyncio.to_thread(
            privacy_service.export_user_data,
            user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return JSONResponse(
        content=data,
        headers={
            "Content-Disposition": (
                f'attachment; filename="xinyu-data-{user["username"]}.json"'
            )
        },
    )


@router.get("/consents")
async def list_consents(request: Request):
    return {
        "consents": privacy_service.get_consents(
            get_current_user(request)["user_id"]
        )
    }


@router.post("/consents")
async def record_consent(payload: ConsentRecordRequest, request: Request):
    return {
        "consent": privacy_service.record_consent(
            get_current_user(request)["user_id"],
            payload.consent_type,
            version=payload.version,
            granted=payload.granted,
            metadata=payload.metadata,
        )
    }


@router.delete("/account")
async def delete_current_account(payload: AccountDeleteRequest, request: Request):
    user = get_current_user(request)
    rate_key = f"account-delete:{user['user_id']}"
    if auth_rate_limit_service.is_limited(
        rate_key,
        max_attempts=5,
        window_seconds=600,
    ):
        raise HTTPException(status_code=429, detail="验证尝试过多，请稍后再试")
    if payload.confirm_username.strip().lower() != user["username"].lower():
        raise HTTPException(status_code=422, detail="确认用户名不匹配")
    with DatabaseManager() as db:
        record = db.db.query(User).filter(User.user_id == user["user_id"]).first()
    if not record:
        raise HTTPException(status_code=404, detail="用户不存在")
    identity_verified = False
    if record.sso_provider == "wechat_mini":
        if not payload.wechat_code:
            raise HTTPException(
                status_code=422,
                detail="注销微信账号前需要重新验证微信身份",
            )
        try:
            openid = await resolve_wechat_openid(payload.wechat_code)
        except ValueError as exc:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=600,
            )
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except Exception as exc:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=600,
            )
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        if openid != record.sso_subject:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=600,
            )
            raise HTTPException(status_code=403, detail="微信身份与当前账号不匹配")
        identity_verified = True
    elif not payload.password:
        raise HTTPException(status_code=422, detail="请输入当前密码")
    try:
        result = await asyncio.to_thread(
            privacy_service.delete_account,
            user["user_id"],
            payload.password or "",
            identity_verified=identity_verified,
        )
    except PermissionError as exc:
        auth_rate_limit_service.record_failure(
            rate_key,
            window_seconds=600,
        )
        raise HTTPException(status_code=403, detail=str(exc))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    auth_rate_limit_service.clear(rate_key)
    return {
        "message": "账号及关联数据已删除。",
        **result,
    }


@router.post("/attachments/cleanup")
async def cleanup_expired_attachments(request: Request):
    require_roles(request, "admin", "super_admin")
    deleted_count = await asyncio.to_thread(
        privacy_service.cleanup_expired_attachments
    )
    return {
        "message": "过期附件清理完成。",
        "deleted_count": deleted_count,
    }


@router.get("/attachments/{file_id}")
async def download_attachment(file_id: str, request: Request):
    """Download one attachment only after checking its owner."""
    user_id = get_current_user(request)["user_id"]
    attachment = privacy_service.get_attachment(user_id, file_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="附件不存在")
    return FileResponse(
        attachment["stored_path"],
        media_type=attachment["mime_type"] or "application/octet-stream",
        filename=attachment["original_name"] or "attachment",
    )
