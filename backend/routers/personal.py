"""Personal-user dashboard, safety, search, backup, and continuity APIs."""

from __future__ import annotations

import asyncio
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic.v1 import BaseModel, Field

from backend.auth.access import get_current_user_id
from backend.auth.rate_limit_service import auth_rate_limit_service
from backend.auth.security import create_app_lock_token
from backend.auth.service import resolve_wechat_openid
from backend.database import DatabaseManager, User
from backend.services.personal_product_service import personal_product_service


router = APIRouter(prefix="/personal", tags=["个人中心"])


class SafetyPlanRequest(BaseModel):
    warning_signs: List[str] = []
    coping_steps: List[str] = []
    safe_environment: str = Field("", max_length=3000)
    professional_contacts: List[Dict[str, Any]] = []


class TrustedContactRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    relationship: str = Field("", max_length=100)
    email: str = Field("", max_length=255)
    phone: str = Field("", max_length=30)
    consent_confirmed: bool = False
    enabled: bool = True


class MemorySummaryRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    summary: str = Field("", max_length=5000)
    tags: List[str] = []
    source_memory_ids: List[str] = []
    user_confirmed: bool = False


class ContinuityDismissRequest(BaseModel):
    days: int = Field(14, ge=1, le=36500)
    forever: bool = False


class ContinuitySnoozeRequest(BaseModel):
    hours: int = Field(24, ge=1, le=168)


class FavoriteRequest(BaseModel):
    resource_type: str = Field(
        ...,
        pattern=r"^(answer|message|memory|practice|plan|journal|resource)$",
    )
    resource_id: str = Field(..., min_length=1, max_length=100)
    title: str = Field("", max_length=300)
    summary: str = Field("", max_length=1000)
    favorite: Optional[bool] = None


class AppLockConfigRequest(BaseModel):
    enabled: bool
    pin: str = Field("", pattern=r"^\d{4,12}$")
    biometric_enabled: bool = False
    auto_lock_minutes: int = Field(5, ge=1, le=120)
    current_pin: str = Field("", pattern=r"^(?:\d{4,12})?$")


class AppLockVerifyRequest(BaseModel):
    pin: str = Field(..., pattern=r"^\d{4,12}$")


class AppLockResetRequest(BaseModel):
    password: Optional[str] = Field(None, max_length=128)
    wechat_code: Optional[str] = Field(None, max_length=512)


class BackupExportRequest(BaseModel):
    password: str = Field(..., min_length=8, max_length=128)


class BackupRestoreRequest(BaseModel):
    password: str = Field(..., min_length=8, max_length=128)
    backup: Dict[str, Any]


@router.get("/dashboard")
async def get_personal_dashboard(request: Request):
    return personal_product_service.dashboard(get_current_user_id(request))


@router.get("/search")
async def search_personal_data(request: Request, q: str, limit: int = 30):
    return personal_product_service.global_search(
        get_current_user_id(request),
        q,
        limit=max(1, min(limit, 100)),
    )


@router.get("/safety-plan")
async def get_safety_plan(request: Request):
    return personal_product_service.get_safety_plan(
        get_current_user_id(request)
    )


@router.put("/safety-plan")
async def update_safety_plan(payload: SafetyPlanRequest, request: Request):
    return personal_product_service.update_safety_plan(
        get_current_user_id(request),
        **payload.dict(),
    )


@router.get("/trusted-contacts")
async def list_trusted_contacts(request: Request):
    return {
        "contacts": personal_product_service.list_contacts(
            get_current_user_id(request)
        )
    }


@router.post("/trusted-contacts")
async def create_trusted_contact(
    payload: TrustedContactRequest,
    request: Request,
):
    return personal_product_service.save_contact(
        get_current_user_id(request),
        payload.dict(),
    )


@router.patch("/trusted-contacts/{contact_id}")
async def update_trusted_contact(
    contact_id: str,
    payload: TrustedContactRequest,
    request: Request,
):
    try:
        return personal_product_service.save_contact(
            get_current_user_id(request),
            payload.dict(),
            contact_id=contact_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/trusted-contacts/{contact_id}")
async def delete_trusted_contact(contact_id: str, request: Request):
    if not personal_product_service.delete_contact(
        get_current_user_id(request),
        contact_id,
    ):
        raise HTTPException(status_code=404, detail="可信联系人不存在")
    return {"message": "可信联系人已删除", "contact_id": contact_id}


@router.get("/memory-summaries")
async def list_memory_summaries(request: Request):
    return {
        "summaries": personal_product_service.list_memory_summaries(
            get_current_user_id(request)
        )
    }


@router.post("/memory-summaries")
async def create_memory_summary(
    payload: MemorySummaryRequest,
    request: Request,
):
    return personal_product_service.save_memory_summary(
        get_current_user_id(request),
        payload.dict(),
    )


@router.post("/memory-summaries/generate")
async def generate_memory_summaries(request: Request):
    return {
        "summaries": personal_product_service.generate_memory_summaries(
            get_current_user_id(request)
        )
    }


@router.patch("/memory-summaries/{summary_id}")
async def update_memory_summary(
    summary_id: str,
    payload: MemorySummaryRequest,
    request: Request,
):
    try:
        return personal_product_service.save_memory_summary(
            get_current_user_id(request),
            payload.dict(),
            summary_id=summary_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/memory-summaries/{summary_id}")
async def delete_memory_summary(summary_id: str, request: Request):
    if not personal_product_service.delete_memory_summary(
        get_current_user_id(request),
        summary_id,
    ):
        raise HTTPException(status_code=404, detail="记忆摘要不存在")
    return {"message": "记忆摘要已删除", "summary_id": summary_id}


@router.get("/continuity")
async def get_continuity_prompts(request: Request):
    return {
        "prompts": personal_product_service.continuity_prompts(
            get_current_user_id(request)
        )
    }


@router.post("/continuity/{source_memory_id}/dismiss")
async def dismiss_continuity_prompt(
    source_memory_id: str,
    request: Request,
    payload: Optional[ContinuityDismissRequest] = None,
):
    return personal_product_service.dismiss_continuity(
        get_current_user_id(request),
        source_memory_id,
        days=payload.days if payload else 14,
        forever=payload.forever if payload else False,
    )


@router.post("/continuity/{source_memory_id}/snooze")
async def snooze_continuity_prompt(
    source_memory_id: str,
    payload: ContinuitySnoozeRequest,
    request: Request,
):
    try:
        return personal_product_service.snooze_continuity(
            get_current_user_id(request),
            source_memory_id,
            hours=payload.hours,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/favorites")
async def list_personal_favorites(
    request: Request,
    limit: int = Query(24, ge=1, le=100),
    cursor: Optional[str] = Query(None, max_length=200),
):
    try:
        return personal_product_service.list_favorites_page(
            get_current_user_id(request),
            limit=limit,
            cursor=cursor,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/favorites/toggle")
async def toggle_personal_favorite(payload: FavoriteRequest, request: Request):
    try:
        return personal_product_service.toggle_favorite(
            get_current_user_id(request),
            **payload.dict(),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/weekly-plan")
async def get_ai_weekly_plan(request: Request):
    return personal_product_service.weekly_plan(get_current_user_id(request))


@router.get("/emotion-action-plan")
async def get_emotion_action_plan(
    request: Request,
    mood: str,
    intensity: int = 5,
    note: str = "",
):
    return personal_product_service.emotion_action_plan(
        get_current_user_id(request),
        mood=mood,
        intensity=max(1, min(intensity, 10)),
        note=note,
    )


@router.get("/practice-effects")
async def get_practice_effects(request: Request):
    return personal_product_service.practice_effects(
        get_current_user_id(request)
    )


@router.get("/weekly-helpful-review")
async def get_weekly_helpful_review(request: Request):
    return personal_product_service.weekly_helpful_review(
        get_current_user_id(request)
    )


@router.get("/app-lock/status")
async def get_app_lock_status(request: Request):
    return personal_product_service.app_lock_status(
        get_current_user_id(request)
    )


@router.put("/app-lock/config")
async def configure_app_lock(
    payload: AppLockConfigRequest,
    request: Request,
):
    try:
        return personal_product_service.configure_app_lock(
            get_current_user_id(request),
            **payload.dict(),
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/app-lock/verify")
async def verify_app_lock(payload: AppLockVerifyRequest, request: Request):
    user_id = get_current_user_id(request)
    rate_key = f"app-lock-verify:{user_id}"
    if auth_rate_limit_service.is_limited(
        rate_key,
        max_attempts=5,
        window_seconds=300,
    ):
        raise HTTPException(status_code=429, detail="PIN 尝试过多，请稍后再试")
    if not personal_product_service.verify_app_lock(
        user_id,
        payload.pin,
    ):
        auth_rate_limit_service.record_failure(
            rate_key,
            window_seconds=300,
        )
        raise HTTPException(status_code=403, detail="应用锁 PIN 不正确")
    auth_rate_limit_service.clear(rate_key)
    return {
        "verified": True,
        "unlock_token": create_app_lock_token(
            user_id=user_id,
            expires_minutes=personal_product_service.app_lock_status(
                user_id
            )["auto_lock_minutes"],
        ),
    }


@router.post("/app-lock/reset")
async def reset_app_lock(payload: AppLockResetRequest, request: Request):
    user_id = get_current_user_id(request)
    rate_key = f"app-lock-reset:{user_id}"
    if auth_rate_limit_service.is_limited(
        rate_key,
        max_attempts=5,
        window_seconds=300,
    ):
        raise HTTPException(status_code=429, detail="验证尝试过多，请稍后再试")
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    if user.sso_provider == "wechat_mini":
        if not payload.wechat_code:
            raise HTTPException(
                status_code=422,
                detail="微信账号需要重新验证微信身份",
            )
        try:
            openid = await resolve_wechat_openid(payload.wechat_code)
        except ValueError as exc:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=300,
            )
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except Exception as exc:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=300,
            )
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        if openid != user.sso_subject:
            auth_rate_limit_service.record_failure(
                rate_key,
                window_seconds=300,
            )
            raise HTTPException(status_code=403, detail="微信身份不匹配")
        identity_verified = True
    else:
        from backend.auth.security import verify_password

        identity_verified = bool(
            payload.password
            and user.password_hash
            and verify_password(payload.password, user.password_hash)
        )
    if not identity_verified:
        auth_rate_limit_service.record_failure(
            rate_key,
            window_seconds=300,
        )
        raise HTTPException(status_code=403, detail="身份验证失败")
    auth_rate_limit_service.clear(rate_key)
    personal_product_service.reset_app_lock(user_id)
    return {"message": "应用锁已重置并关闭"}


@router.post("/backup/export")
async def export_encrypted_backup(
    payload: BackupExportRequest,
    request: Request,
):
    return await asyncio.to_thread(
        personal_product_service.export_encrypted_backup,
        get_current_user_id(request),
        payload.password,
    )


@router.post("/backup/restore")
async def restore_encrypted_backup(
    payload: BackupRestoreRequest,
    request: Request,
):
    try:
        return await asyncio.to_thread(
            personal_product_service.restore_encrypted_backup,
            get_current_user_id(request),
            payload.backup,
            payload.password,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
