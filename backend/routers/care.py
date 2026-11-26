"""Proactive care preferences and in-app notifications."""

from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic.v1 import BaseModel, Field

from backend.auth.access import get_current_user_id
from backend.services.proactive_care_service import proactive_care_service
from backend.services.web_push_service import web_push_service
from backend.services.admin_operations_service import admin_operations_service


router = APIRouter(prefix="/care", tags=["主动关怀"])

# 主动关怀采用“用户明确开启 + 免打扰 + 每日上限”策略。
# 外部邮件/短信只发送到已验证联系方式；通道失败会写入 NotificationDelivery。


class CarePreferenceRequest(BaseModel):
    enabled: Optional[bool] = None
    quiet_start: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    quiet_end: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    daily_limit: Optional[int] = Field(None, ge=0, le=10)
    timezone: Optional[str] = Field(None, max_length=64)
    channel: Optional[str] = Field(None, pattern=r"^(in_app|email|sms)$")
    growth_reminders_enabled: Optional[bool] = None
    weekly_review_enabled: Optional[bool] = None


class CarePauseRequest(BaseModel):
    minutes: int = Field(0, ge=0, le=10080)


class PushSubscriptionRequest(BaseModel):
    endpoint: str = Field(..., min_length=1, max_length=8000)
    p256dh: str = Field(..., min_length=1, max_length=2000)
    auth: str = Field(..., min_length=1, max_length=1000)
    user_agent: str = Field("", max_length=500)


@router.get("/settings")
async def get_care_settings(request: Request):
    return proactive_care_service.get_preferences(get_current_user_id(request))


@router.post("/settings")
async def update_care_settings(payload: CarePreferenceRequest, request: Request):
    return proactive_care_service.update_preferences(
        get_current_user_id(request),
        **payload.dict(exclude_unset=True),
    )


@router.post("/pause")
async def pause_care(payload: CarePauseRequest, request: Request):
    return proactive_care_service.pause_care(
        get_current_user_id(request),
        minutes=payload.minutes,
    )


@router.get("/notifications")
async def get_care_notifications(request: Request):
    return {
        "notifications": proactive_care_service.get_ready_notifications(
            get_current_user_id(request)
        )
    }


@router.post("/notifications/{notification_id}/click")
async def track_notification_click(notification_id: str, request: Request):
    try:
        return admin_operations_service.record_notification_click(
            notification_id,
            get_current_user_id(request),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/announcements")
async def get_active_announcements(request: Request):
    get_current_user_id(request)
    return {
        "announcements": admin_operations_service.active_announcements()
    }


@router.get("/push/config")
async def get_push_config():
    return web_push_service.public_config()


@router.post("/push/subscriptions")
async def register_push_subscription(
    payload: PushSubscriptionRequest,
    request: Request,
):
    try:
        return web_push_service.register_subscription(
            get_current_user_id(request),
            endpoint=payload.endpoint,
            p256dh=payload.p256dh,
            auth=payload.auth,
            user_agent=payload.user_agent,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete("/push/subscriptions/{subscription_id}")
async def delete_push_subscription(
    subscription_id: str,
    request: Request,
):
    deleted = web_push_service.remove_subscription(
        get_current_user_id(request),
        subscription_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="推送订阅不存在")
    return {"deleted": True, "subscription_id": subscription_id}


@router.get("/tasks")
async def get_care_tasks(request: Request, limit: int = 30):
    return {
        "tasks": proactive_care_service.list_tasks(
            get_current_user_id(request),
            limit=limit,
        )
    }


@router.delete("/tasks/{task_id}")
async def cancel_care_task(task_id: str, request: Request):
    success = proactive_care_service.cancel_task(
        get_current_user_id(request),
        task_id,
    )
    if not success:
        raise HTTPException(status_code=404, detail="关怀任务不存在")
    return {"message": "关怀任务已取消", "task_id": task_id}
