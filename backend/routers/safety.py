"""Crisis support resources, user events, and human-handoff queue."""

from datetime import datetime
from types import SimpleNamespace
from typing import Optional

from fastapi import APIRouter, Body, HTTPException, Request
from pydantic import BaseModel, Field

from backend.auth.access import get_current_user_id, require_roles
from backend.database import CrisisEvent, DatabaseManager
from backend.services.crisis_safety_service import CRISIS_RESOURCES, CrisisSafetyService
from backend.services.notification_service import notification_service


router = APIRouter(prefix="/safety", tags=["危机安全"])
crisis_safety_service = CrisisSafetyService()

# 用户接口和管理接口共用危机数据，但权限边界不同：
# - 用户只能查看/处理自己的危机事件。
# - queue 和 handoff 仅管理员可访问。
# - 外部转接只发送最小必要信息，不发送用户原始危机文本。


class CrisisResolutionRequest(BaseModel):
    resolution_note: str = Field(default="", max_length=2000)


class CrisisHandoffRequest(BaseModel):
    channel: str = Field(..., pattern=r"^(webhook|email|sms)$")


class CrisisSafetyAcknowledgementRequest(BaseModel):
    """Minimal, non-content correction reason for a false-positive panel."""

    reason_code: Optional[str] = Field(
        None,
        pattern=r"^(literature|third_party|safe_now|other)$",
    )


@router.get("/resources")
async def get_crisis_resources():
    return {"resources": CRISIS_RESOURCES}


@router.get("/crisis/events")
async def get_my_crisis_events(request: Request, limit: int = 20):
    return {
        "events": crisis_safety_service.get_user_events(
            get_current_user_id(request),
            limit=limit,
        )
    }


@router.post("/crisis/events/{event_id}/handoff")
async def request_human_support(event_id: str, request: Request):
    try:
        event = crisis_safety_service.request_handoff(
            event_id,
            get_current_user_id(request),
        )
        return {
            "message": "人工支持请求已进入队列。若你正面临立即危险，请先拨打 120 或 110。",
            "event": event,
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/crisis/events/{event_id}/acknowledge")
async def acknowledge_current_safety(
    event_id: str,
    request: Request,
    payload: Optional[CrisisSafetyAcknowledgementRequest] = Body(None),
):
    try:
        event = crisis_safety_service.acknowledge_safe(
            event_id,
            get_current_user_id(request),
            reason_code=payload.reason_code if payload else None,
        )
        return {
            "message": "已记录你的当前反馈。如果状态发生变化，请随时申请人工支持。",
            "event": event,
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/crisis/queue")
async def get_crisis_support_queue(
    request: Request,
    status: Optional[str] = None,
    limit: int = 50,
):
    require_roles(request, "admin", "super_admin")
    return {
        "events": crisis_safety_service.get_support_queue(status=status, limit=limit)
    }


@router.post("/crisis/queue/{event_id}/resolve")
async def resolve_crisis_event(
    event_id: str,
    payload: CrisisResolutionRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    try:
        event = crisis_safety_service.resolve_event(
            event_id,
            assigned_to=user["user_id"],
            resolution_note=payload.resolution_note,
        )
        return {"message": "危机事件已标记为处理完成。", "event": event}
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/crisis/queue/{event_id}/handoff")
async def external_crisis_handoff(
    event_id: str,
    payload: CrisisHandoffRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        event = (
            db.db.query(CrisisEvent)
            .filter(CrisisEvent.event_id == event_id)
            .first()
        )
        if not event:
            raise HTTPException(status_code=404, detail="危机事件不存在")
        if event.status in {"resolved", "self_reported_safe"}:
            raise HTTPException(status_code=409, detail="危机事件已经结束")
        event_snapshot = SimpleNamespace(
            event_id=event.event_id,
            user_id=event.user_id,
            risk_level=event.risk_level,
            created_at=event.created_at,
        )
    delivery = notification_service.deliver_crisis_handoff(
        event=event_snapshot,
        channel=payload.channel,
        actor_id=user["user_id"],
    )
    with DatabaseManager() as db:
        event = (
            db.db.query(CrisisEvent)
            .filter(CrisisEvent.event_id == event_id)
            .first()
        )
        if not event:
            raise HTTPException(status_code=404, detail="危机事件不存在")
        event.status = (
            "external_handoff_sent"
            if delivery["status"] == "sent"
            else "handoff_requested"
        )
        event.updated_at = datetime.utcnow()
        db.db.commit()
        db.db.refresh(event)
        serialized = crisis_safety_service._serialize(event)
    return {
        "message": (
            "外部危机转接已发送"
            if delivery["status"] == "sent"
            else "外部转接失败，事件仍保留在人工队列"
        ),
        "event": serialized,
        "delivery": delivery,
    }
