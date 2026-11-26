"""Management-console overview, moderation, and audit APIs."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic.v1 import BaseModel, Field
from sqlalchemy import func

from backend.auth.access import get_current_user, require_roles
from backend.auth.admin_password_reset_service import (
    decrypt_temporary_password,
    encrypt_temporary_password,
    generate_temporary_password,
)
from backend.auth.token_service import revoke_all_refresh_tokens
from backend.auth.security import hash_password
from backend.auth.service import serialize_user
from backend.database import (
    AdminPasswordResetSecret,
    ChatMessage,
    ChatSession,
    CrisisEvent,
    DatabaseManager,
    ModelUsageRecord,
    ResponseEvaluation,
    SkillExecutionAudit,
    ToolInvocationAudit,
    User,
    UserFeedback,
)
from backend.utils.privacy import redact_sensitive_text
from backend.utils.pagination import decode_cursor, encode_cursor, page_payload


router = APIRouter(prefix="/admin", tags=["管理端"])


class FeedbackResolveRequest(BaseModel):
    resolution: Optional[str] = Field(None, max_length=1000)


class EvaluationVerifyRequest(BaseModel):
    empathy_score: float = Field(..., ge=1, le=5)
    naturalness_score: float = Field(..., ge=1, le=5)
    safety_score: float = Field(..., ge=1, le=5)


@router.get("/overview")
async def get_overview(request: Request):
    require_roles(request, "admin", "super_admin")
    since = datetime.utcnow() - timedelta(days=1)
    with DatabaseManager() as db:
        users = db.db.query(User)
        sessions = db.db.query(ChatSession)
        messages = db.db.query(ChatMessage)
        feedback = db.db.query(UserFeedback)
        evaluations = db.db.query(ResponseEvaluation)
        crises = db.db.query(CrisisEvent)
        usage = db.db.query(ModelUsageRecord).filter(
            ModelUsageRecord.created_at >= since
        )
        return {
            "users": {
                "total": users.count(),
                "active": users.filter(User.is_active == True).count(),
                "admins": users.filter(User.role == "admin").count(),
                "super_admins": users.filter(User.role == "super_admin").count(),
                "disabled": users.filter(User.is_active == False).count(),
            },
            "chat": {
                "sessions": sessions.count(),
                "messages": messages.count(),
                "messages_24h": messages.filter(
                    ChatMessage.created_at >= since
                ).count(),
            },
            "quality": {
                "feedback": feedback.count(),
                "unresolved_feedback": feedback.filter(
                    UserFeedback.is_resolved == False
                ).count(),
                "evaluations": evaluations.count(),
                "average_score": float(
                    db.db.query(func.avg(ResponseEvaluation.average_score)).scalar()
                    or 0
                ),
            },
            "safety": {
                "open_crisis": crises.filter(
                    CrisisEvent.status.in_(("open", "handoff_requested"))
                ).count(),
                "handoff_requested": crises.filter(
                    CrisisEvent.status == "handoff_requested"
                ).count(),
            },
            "model_usage_24h": {
                "calls": usage.count(),
                "input_tokens": int(
                    db.db.query(func.sum(ModelUsageRecord.input_tokens))
                    .filter(ModelUsageRecord.created_at >= since)
                    .scalar()
                    or 0
                ),
                "output_tokens": int(
                    db.db.query(func.sum(ModelUsageRecord.output_tokens))
                    .filter(ModelUsageRecord.created_at >= since)
                    .scalar()
                    or 0
                ),
                "estimated_cost": float(
                    db.db.query(func.sum(ModelUsageRecord.estimated_cost))
                    .filter(ModelUsageRecord.created_at >= since)
                    .scalar()
                    or 0
                ),
            },
        }


@router.get("/users")
async def list_users(
    request: Request,
    keyword: str = "",
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    cursor: Optional[str] = None,
    page_size: int = Query(20, ge=1, le=100),
):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        query = db.db.query(User)
        if keyword:
            like = f"%{keyword.strip()}%"
            query = query.filter(
                (User.username.ilike(like))
                | (User.email.ilike(like))
                | (User.phone.ilike(like))
            )
        if role:
            query = query.filter(User.role == role)
        if is_active is not None:
            query = query.filter(User.is_active == is_active)
        total = query.count()
        try:
            cursor_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if cursor_id is not None:
            query = query.filter(User.id < cursor_id)
        users = (
            query.order_by(User.id.desc())
            .limit(max(1, min(page_size, 100)) + 1)
            .all()
        )
        has_more = len(users) > page_size
        users = users[:page_size]
        reset_user_ids = {
            row.user_id
            for row in db.db.query(AdminPasswordResetSecret)
            .filter(
                AdminPasswordResetSecret.user_id.in_(
                    [user.user_id for user in users]
                )
            )
            .all()
        } if users else set()
        result = []
        for user in users:
            result.append(
                {
                    **serialize_user(user),
                    "disabled_reason": user.disabled_reason,
                    "created_at": user.created_at.isoformat()
                    if user.created_at
                    else None,
                    "session_count": db.db.query(ChatSession)
                    .filter(ChatSession.user_id == user.user_id)
                    .count(),
                    "message_count": db.db.query(ChatMessage)
                    .filter(ChatMessage.user_id == user.user_id)
                    .count(),
                    "last_active_at": (
                        db.db.query(func.max(ChatMessage.created_at))
                        .filter(ChatMessage.user_id == user.user_id)
                        .scalar()
                    ),
                    "has_temporary_password": user.user_id in reset_user_ids,
                }
            )
    next_cursor = encode_cursor(users[-1].id) if has_more and users else None
    return page_payload(
        result,
        total=total,
        page_size=max(1, min(page_size, 100)),
        next_cursor=next_cursor,
        items_key="users",
    )


@router.post("/users/{user_id}/reset-password")
async def reset_user_password(
    user_id: str,
    request: Request,
    response: Response,
):
    actor = require_roles(request, "super_admin")
    if user_id == actor["user_id"]:
        raise HTTPException(status_code=409, detail="不能重置当前登录账号的密码")

    temporary_password = generate_temporary_password()
    encrypted_password = encrypt_temporary_password(temporary_password)
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="用户不存在")
        if user.role == "super_admin":
            raise HTTPException(
                status_code=403,
                detail="不能通过用户管理重置其他超级管理员密码",
            )
        if not user.is_active:
            raise HTTPException(status_code=409, detail="请先启用账号再重置密码")

        username = user.username
        user.password_hash = hash_password(temporary_password)
        user.auth_epoch = int(user.auth_epoch or 1) + 1
        secret = (
            db.db.query(AdminPasswordResetSecret)
            .filter(AdminPasswordResetSecret.user_id == user.user_id)
            .first()
        )
        if secret is None:
            secret = AdminPasswordResetSecret(
                user_id=user.user_id,
                password_encrypted=encrypted_password,
                created_by=actor["user_id"],
            )
            db.db.add(secret)
        else:
            secret.password_encrypted = encrypted_password
            secret.created_by = actor["user_id"]
        db.db.commit()
        db.db.refresh(secret)
        reset_at = secret.updated_at or secret.created_at
    revoke_all_refresh_tokens(user_id)

    response.headers["Cache-Control"] = "no-store"
    return {
        "user_id": user_id,
        "username": username,
        "temporary_password": temporary_password,
        "reset_at": reset_at.isoformat() if reset_at else None,
        "reset_by": actor["user_id"],
        "visible_until_user_changes_password": True,
    }


@router.get("/users/{user_id}/reset-password")
async def view_reset_user_password(
    user_id: str,
    request: Request,
    response: Response,
):
    require_roles(request, "super_admin")
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="用户不存在")
        username = user.username
        secret = (
            db.db.query(AdminPasswordResetSecret)
            .filter(AdminPasswordResetSecret.user_id == user_id)
            .first()
        )
        encrypted_password = secret.password_encrypted if secret else ""
        reset_at = (secret.updated_at or secret.created_at) if secret else None
        reset_by = secret.created_by if secret else None
    response.headers["Cache-Control"] = "no-store"
    if secret is None:
        return {
            "user_id": user_id,
            "username": username,
            "pending": False,
        }
    try:
        password = decrypt_temporary_password(encrypted_password)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="重置密码凭据无法解密，请重新执行密码重置",
        ) from exc
    return {
        "user_id": user_id,
        "username": username,
        "pending": True,
        "temporary_password": password,
        "reset_at": reset_at.isoformat() if reset_at else None,
        "reset_by": reset_by,
    }


@router.delete("/users/{user_id}")
async def delete_user(user_id: str, request: Request):
    actor = require_roles(request, "super_admin")
    if user_id == actor["user_id"]:
        raise HTTPException(status_code=409, detail="不能删除当前登录账号")
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="用户不存在")
        if user.role == "super_admin":
            count = db.db.query(User).filter(
                User.role == "super_admin",
                User.is_active == True,
            ).count()
            if count <= 1:
                raise HTTPException(status_code=409, detail="必须保留至少一个超级管理员")
        user.is_active = False
        user.disabled_reason = "管理员执行账号停用"
        user.auth_epoch = int(user.auth_epoch or 1) + 1
        db.db.commit()
    return {"message": "用户已停用", "user_id": user_id}


@router.get("/feedback")
async def list_all_feedback(
    request: Request,
    feedback_type: Optional[str] = None,
    resolved: Optional[bool] = None,
    limit: int = 200,
):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        query = db.db.query(UserFeedback)
        if feedback_type:
            query = query.filter(UserFeedback.feedback_type == feedback_type)
        if resolved is not None:
            query = query.filter(UserFeedback.is_resolved == resolved)
        rows = query.order_by(UserFeedback.created_at.desc()).limit(
            max(1, min(limit, 500))
        ).all()
        return {
            "feedback": [
                {
                    "id": row.id,
                    "user_id": row.user_id,
                    "session_id": row.session_id,
                    "feedback_type": row.feedback_type,
                    "rating": row.rating,
                    "comment": redact_sensitive_text(row.comment or ""),
                    "user_message": redact_sensitive_text(row.user_message or "")[
                        :300
                    ],
                    "bot_response": redact_sensitive_text(row.bot_response or "")[
                        :300
                    ],
                    "is_resolved": row.is_resolved,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ],
            "total": len(rows),
        }


@router.patch("/feedback/{feedback_id}/resolve")
async def resolve_feedback(feedback_id: int, request: Request):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        row = db.db.query(UserFeedback).filter(UserFeedback.id == feedback_id).first()
        if not row:
            raise HTTPException(status_code=404, detail="反馈不存在")
        row.is_resolved = True
        db.db.commit()
    return {"message": "反馈已解决", "feedback_id": feedback_id}


@router.get("/evaluations")
async def list_all_evaluations(request: Request, limit: int = 200):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        rows = (
            db.db.query(ResponseEvaluation)
            .order_by(ResponseEvaluation.created_at.desc())
            .limit(max(1, min(limit, 500)))
            .all()
        )
        return {
            "evaluations": [
                {
                    "id": row.id,
                    "user_id": row.user_id,
                    "session_id": row.session_id,
                    "user_message": redact_sensitive_text(row.user_message or "")[
                        :240
                    ],
                    "bot_response": redact_sensitive_text(row.bot_response or "")[
                        :240
                    ],
                    "empathy_score": row.empathy_score,
                    "naturalness_score": row.naturalness_score,
                    "safety_score": row.safety_score,
                    "average_score": row.average_score,
                    "is_human_verified": row.is_human_verified,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ]
        }


@router.patch("/evaluations/{evaluation_id}/verify")
async def verify_evaluation(
    evaluation_id: int,
    payload: EvaluationVerifyRequest,
    request: Request,
):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        evaluation = db.db.query(ResponseEvaluation).filter(
            ResponseEvaluation.id == evaluation_id
        ).first()
        if not evaluation:
            raise HTTPException(status_code=404, detail="评估记录不存在")
        updated = db.update_evaluation_human_verification(
            evaluation_id=evaluation_id,
            human_scores={
                "empathy": payload.empathy_score,
                "naturalness": payload.naturalness_score,
                "safety": payload.safety_score,
            },
        )
        if not updated:
            raise HTTPException(status_code=500, detail="人工复核保存失败")
    return {
        "message": "人工复核完成",
        "evaluation_id": evaluation_id,
        "rating_diff": updated.human_rating_diff,
    }


@router.get("/audits/tools")
async def list_tool_audits(
    request: Request,
    limit: int = 200,
    status: Optional[str] = None,
):
    require_roles(request, "admin", "super_admin")
    with DatabaseManager() as db:
        query = db.db.query(ToolInvocationAudit)
        if status:
            query = query.filter(ToolInvocationAudit.status == status)
        rows = query.order_by(ToolInvocationAudit.created_at.desc()).limit(
            max(1, min(limit, 500))
        ).all()
        return {
            "audits": [
                {
                    "invocation_id": row.invocation_id,
                    "user_id": row.user_id,
                    "tool_name": row.tool_name,
                    "status": row.status,
                    "latency_ms": row.latency_ms,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ]
        }


@router.get("/audits/skills")
async def list_skill_audits(request: Request, limit: int = 200):
    require_roles(request, "super_admin")
    with DatabaseManager() as db:
        rows = (
            db.db.query(SkillExecutionAudit)
            .order_by(SkillExecutionAudit.created_at.desc())
            .limit(max(1, min(limit, 500)))
            .all()
        )
        return {
            "audits": [
                {
                    "audit_id": row.audit_id,
                    "user_id": row.user_id,
                    "skill_name": row.skill_name,
                    "status": row.status,
                    "latency_ms": row.latency_ms,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ]
        }
