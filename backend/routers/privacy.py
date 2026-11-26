"""User-facing privacy, consent, export, and account deletion APIs."""

import asyncio
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic.v1 import BaseModel, Field

from backend.auth.access import get_current_user, require_roles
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
    password: str = Field(..., min_length=1, max_length=128)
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
    if payload.confirm_username.strip().lower() != user["username"].lower():
        raise HTTPException(status_code=422, detail="确认用户名不匹配")
    try:
        result = await asyncio.to_thread(
            privacy_service.delete_account,
            user["user_id"],
            payload.password,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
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
