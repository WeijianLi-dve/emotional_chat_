"""Admin operations center for quality, safety, notifications, and runtime flags."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic.v1 import BaseModel, Field

from backend.auth.access import require_roles
from backend.database import DatabaseManager, NotificationDelivery
from backend.services.admin_operations_service import admin_operations_service
from backend.services.notification_service import notification_service


router = APIRouter(prefix="/admin/operations", tags=["管理端智能运维"])


class FlagUpdateRequest(BaseModel):
    value: Any
    reason: str = Field(..., min_length=5, max_length=1000)


class AnnouncementRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=5000)
    severity: str = Field("info", pattern=r"^(info|warning|maintenance)$")
    audience: str = Field("all", pattern=r"^all$")
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None


class ConflictBatchRequest(BaseModel):
    conflict_ids: List[str] = Field(..., min_items=1, max_items=100)
    resolution: str = Field(
        ...,
        pattern=r"^(keep_left|keep_right|keep_both)$",
    )


class ConfigRollbackRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)


class RagQuarantineRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=2000)


class AnnouncementToggleRequest(BaseModel):
    enabled: bool


class SupportCaseCreateRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field("general", max_length=50)
    priority: str = Field("normal", pattern=r"^(low|normal|high|urgent)$")
    details: str = Field("", max_length=5000)


class SupportCaseUpdateRequest(BaseModel):
    status: str = Field(..., pattern=r"^(open|in_progress|waiting|resolved|closed)$")
    assignee_id: Optional[str] = Field(None, max_length=100)
    resolution: str = Field("", max_length=5000)


class ApprovalCreateRequest(BaseModel):
    action_type: str = Field(..., min_length=2, max_length=80)
    target_id: str = Field("", max_length=100)
    reason: str = Field(..., min_length=5, max_length=2000)
    payload: Dict[str, Any] = Field(default_factory=dict)


class ApprovalReviewRequest(BaseModel):
    status: str = Field(..., pattern=r"^(approved|rejected)$")
    review_note: str = Field("", max_length=2000)


@router.get("/system")
async def get_operations_system(request: Request):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.system_operations()


@router.get("/flags")
async def list_runtime_flags(request: Request):
    require_roles(request, "admin", "super_admin")
    return {"flags": admin_operations_service.list_flags()}


@router.patch("/flags/{key}")
async def update_runtime_flag(
    key: str,
    payload: FlagUpdateRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    if include_content and user.get("role") != "super_admin":
        raise HTTPException(status_code=403, detail="只有超级管理员可查看记忆正文")
    try:
        return admin_operations_service.update_flag(
            key,
            payload.value,
            reason=payload.reason,
            actor_id=user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/config-audits")
async def list_config_audits(request: Request, limit: int = 100):
    require_roles(request, "admin", "super_admin")
    return {
        "audits": admin_operations_service.config_audits(limit),
    }


@router.post("/config-audits/{audit_id}/rollback")
async def rollback_config(
    audit_id: int,
    payload: ConfigRollbackRequest,
    request: Request,
):
    user = require_roles(request, "super_admin")
    try:
        return admin_operations_service.rollback_config(
            audit_id,
            reason=payload.reason,
            actor_id=user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/memory-quality")
async def get_memory_quality(
    request: Request,
    user_id: Optional[str] = None,
    include_content: bool = False,
    reason: str = "",
):
    user = require_roles(request, "super_admin")
    try:
        return admin_operations_service.memory_quality(
            user_id=user_id,
            include_content=include_content,
            reason=reason,
            actor_id=user["user_id"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/memory-vector-check")
async def check_memory_vectors(request: Request):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.memory_vector_check()


@router.post("/memory-conflicts/batch-resolve")
async def resolve_memory_conflicts(
    payload: ConflictBatchRequest,
    request: Request,
):
    user = require_roles(request, "super_admin")
    try:
        return admin_operations_service.batch_resolve_conflicts(
            payload.conflict_ids,
            payload.resolution,
            user["user_id"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/notification-quality")
async def get_notification_quality(
    request: Request,
    days: int = Query(30, ge=1, le=365),
):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.notification_quality(days)


@router.post("/notifications/{notification_id}/retry")
async def retry_notification(notification_id: str, request: Request):
    user = require_roles(request, "super_admin")
    with DatabaseManager() as db:
        row = (
            db.db.query(NotificationDelivery)
            .filter(NotificationDelivery.notification_id == notification_id)
            .first()
        )
        if not row:
            raise HTTPException(status_code=404, detail="通知记录不存在")
        if row.status != "failed":
            raise HTTPException(status_code=409, detail="只有失败通知可以重试")
        if row.channel not in {"email", "sms"}:
            raise HTTPException(status_code=422, detail="该渠道不支持手动重试")
        user_id = row.user_id
        channel = row.channel
        related_id = row.related_id or notification_id
    return admin_operations_service.create_background_task(
        task_type="notification_retry",
        actor_id=user["user_id"],
        details={
            "notification_id": notification_id,
            "user_id": user_id,
            "related_id": related_id,
            "channel": channel,
        },
        max_attempts=3,
    )


@router.get("/crisis-quality")
async def get_crisis_quality(
    request: Request,
    days: int = Query(90, ge=1, le=365),
):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.crisis_quality(days)


@router.get("/rag-quality")
async def get_rag_quality(
    request: Request,
    days: int = Query(30, ge=1, le=365),
):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.rag_quality(days)


@router.post("/rag-sources/{source_id}/quarantine")
async def quarantine_rag_source(
    source_id: str,
    payload: RagQuarantineRequest,
    request: Request,
):
    user = require_roles(request, "super_admin")
    try:
        return admin_operations_service.quarantine_rag_source(
            source_id,
            reason=payload.reason,
            actor_id=user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/announcements")
async def list_announcements(request: Request):
    require_roles(request, "admin", "super_admin")
    return {
        "announcements": admin_operations_service.list_announcements(),
    }


@router.post("/announcements")
async def create_announcement(
    payload: AnnouncementRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    return admin_operations_service.create_announcement(
        title=payload.title,
        body=payload.body,
        severity=payload.severity,
        audience=payload.audience,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        actor_id=user["user_id"],
    )


@router.patch("/announcements/{announcement_id}")
async def toggle_announcement(
    announcement_id: str,
    payload: AnnouncementToggleRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.set_announcement_enabled(
            announcement_id,
            payload.enabled,
            user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/data-retention")
async def get_data_retention(request: Request):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.data_retention()


@router.get("/support-cases")
async def list_support_cases(
    request: Request,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    cursor: Optional[str] = None,
    page_size: int = Query(20, ge=1, le=100),
):
    require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.paginate_support_cases(
            status=status,
            priority=priority,
            cursor=cursor,
            page_size=page_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/support-cases")
async def create_support_case(
    payload: SupportCaseCreateRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    return admin_operations_service.create_support_case(
        **payload.dict(),
        actor_id=user["user_id"],
    )


@router.patch("/support-cases/{case_id}")
async def update_support_case(
    case_id: str,
    payload: SupportCaseUpdateRequest,
    request: Request,
):
    require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.update_support_case(
            case_id,
            **payload.dict(),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/approvals")
async def list_approvals(
    request: Request,
    status: Optional[str] = None,
    cursor: Optional[str] = None,
    page_size: int = Query(20, ge=1, le=100),
):
    require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.paginate_approval_requests(
            status=status,
            cursor=cursor,
            page_size=page_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/approvals")
async def create_approval(payload: ApprovalCreateRequest, request: Request):
    user = require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.create_approval_request(
            **payload.dict(),
            actor_id=user["user_id"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/approvals/{approval_id}/review")
async def review_approval(
    approval_id: str,
    payload: ApprovalReviewRequest,
    request: Request,
):
    user = require_roles(request, "super_admin")
    try:
        return admin_operations_service.review_approval(
            approval_id,
            **payload.dict(),
            reviewer_id=user["user_id"],
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/background-tasks")
async def list_background_tasks(
    request: Request,
    status: Optional[str] = None,
    task_type: Optional[str] = None,
    cursor: Optional[str] = None,
    page_size: int = Query(20, ge=1, le=100),
):
    require_roles(request, "admin", "super_admin")
    try:
        return admin_operations_service.paginate_background_tasks(
            status=status,
            task_type=task_type,
            cursor=cursor,
            page_size=page_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/background-tasks/rag-governance")
async def start_rag_governance_task(
    request: Request,
):
    user = require_roles(request, "super_admin")
    task = admin_operations_service.create_background_task(
        task_type="rag_governance_rebuild",
        actor_id=user["user_id"],
        details={"scope": "governance_metadata"},
    )
    return task


@router.post("/background-tasks/{task_id}/retry")
async def retry_background_task(task_id: str, request: Request):
    require_roles(request, "super_admin")
    try:
        return admin_operations_service.retry_background_task(task_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/audit-alerts")
async def get_audit_alerts(request: Request):
    require_roles(request, "admin", "super_admin")
    return admin_operations_service.audit_alerts()
