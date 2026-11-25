#!/usr/bin/env python3
"""
反馈相关路由
"""

from fastapi import APIRouter, HTTPException, Request
from backend.models import FeedbackRequest, FeedbackResponse, FeedbackStatistics, FeedbackListResponse
from backend.database import (
    CarePreference,
    DatabaseManager,
    GrowthReminder,
    UserPersonalization,
)
from backend.logging_config import get_logger
from backend.auth.access import (
    get_current_user_id,
    require_session_owner_if_exists,
    require_user_scope,
)

router = APIRouter(prefix="/feedback", tags=["反馈"])
logger = get_logger(__name__)

QUICK_FEEDBACK_TYPES = {
    "felt_heard",
    "too_long",
    "too_preachy",
    "not_this",
    "need_space",
}


def _apply_quick_feedback_preference(db, user_id: str, feedback_type: str):
    if feedback_type not in QUICK_FEEDBACK_TYPES:
        return {}

    import json
    from datetime import datetime, timedelta

    config = (
        db.db.query(UserPersonalization)
        .filter(UserPersonalization.user_id == user_id)
        .first()
    )
    if not config:
        config = UserPersonalization(user_id=user_id)
        db.db.add(config)
        db.db.flush()
    try:
        preferences = json.loads(config.communication_preferences or "{}")
    except (TypeError, json.JSONDecodeError):
        preferences = {}
    if not isinstance(preferences, dict):
        preferences = {}

    applied = {}
    if feedback_type == "felt_heard":
        config.positive_feedbacks = int(config.positive_feedbacks or 0) + 1
        applied["positive_feedback_recorded"] = True
    elif feedback_type == "too_long":
        config.response_length = "short"
        preferences["response_length"] = "short"
        preferences["brevity"] = "concise"
        applied["response_length"] = "short"
    elif feedback_type == "too_preachy":
        preferences["avoid_unsolicited_advice"] = True
        preferences["suggestion_frequency"] = "low"
        applied["suggestion_frequency"] = "low"
    elif feedback_type == "not_this":
        preferences["avoid_unsolicited_advice"] = True
        preferences["allow_topic_shift"] = True
        applied["allow_topic_shift"] = True
    elif feedback_type == "need_space":
        preferences["prefer_space"] = True
        preferences["suggestion_frequency"] = "low"
        care = (
            db.db.query(CarePreference)
            .filter(CarePreference.user_id == user_id)
            .first()
        )
        if not care:
            care = CarePreference(user_id=user_id)
            db.db.add(care)
        paused_until = datetime.utcnow() + timedelta(hours=24)
        care.paused_until = paused_until
        (
            db.db.query(GrowthReminder)
            .filter(
                GrowthReminder.user_id == user_id,
                GrowthReminder.enabled == True,
                GrowthReminder.next_remind_at < paused_until,
            )
            .update(
                {GrowthReminder.next_remind_at: paused_until},
                synchronize_session=False,
            )
        )
        applied["care_paused_until"] = care.paused_until.isoformat()

    config.communication_preferences = json.dumps(
        preferences,
        ensure_ascii=False,
    )
    config.config_version = int(config.config_version or 0) + 1
    return applied


# 反馈必须绑定当前用户的 user_id；如果带 session_id，
# 还要验证该会话属于当前用户，防止向其他会话插入反馈。


@router.post("/", response_model=FeedbackResponse)
async def submit_feedback(payload: FeedbackRequest, request: Request):
    """提交用户反馈"""
    try:
        user_id = require_user_scope(request, payload.user_id)
        require_session_owner_if_exists(request, payload.session_id)
        with DatabaseManager() as db:
            feedback = db.save_feedback(
                session_id=payload.session_id,
                user_id=user_id,
                message_id=payload.message_id,
                feedback_type=payload.feedback_type,
                rating=payload.rating,
                comment=payload.comment or "",
                user_message=payload.user_message or "",
                bot_response=payload.bot_response or ""
            )
            preferences_applied = _apply_quick_feedback_preference(
                db,
                user_id,
                payload.feedback_type or "",
            )
            if preferences_applied:
                db.db.commit()

            try:
                from backend.ab_testing import get_ab_test_manager

                get_ab_test_manager().log_feedback(
                    user_id=user_id,
                    session_id=payload.session_id,
                    feedback_type=payload.feedback_type,
                    rating=float(payload.rating or 0),
                )
            except Exception as exc:
                logger.warning("A/B 反馈事件记录失败: %s", exc)
            
            return FeedbackResponse(
                feedback_id=feedback.id,
                session_id=feedback.session_id,
                feedback_type=feedback.feedback_type,
                rating=feedback.rating,
                created_at=feedback.created_at
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("提交反馈错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="提交反馈失败")


@router.get("/statistics", response_model=FeedbackStatistics)
async def get_feedback_statistics(request: Request):
    """获取反馈统计信息"""
    try:
        with DatabaseManager() as db:
            stats = db.get_feedback_statistics(
                user_id=get_current_user_id(request)
            )
            return FeedbackStatistics(**stats)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取反馈统计错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取反馈统计失败")


@router.get("/list", response_model=FeedbackListResponse)
async def get_feedback_list(
    request: Request,
    feedback_type: str = None,
    limit: int = 100,
):
    """获取反馈列表"""
    try:
        with DatabaseManager() as db:
            feedbacks = db.get_all_feedback(
                feedback_type=feedback_type,
                limit=limit,
                user_id=get_current_user_id(request),
            )
            
            feedback_list = [
                {
                    "id": f.id,
                    "session_id": f.session_id,
                    "user_id": f.user_id,
                    "message_id": f.message_id,
                    "feedback_type": f.feedback_type,
                    "rating": f.rating,
                    "comment": f.comment,
                    "user_message": f.user_message,
                    "bot_response": f.bot_response,
                    "created_at": f.created_at.isoformat() if f.created_at else None,
                    "is_resolved": f.is_resolved
                }
                for f in feedbacks
            ]
            
            return FeedbackListResponse(
                feedbacks=feedback_list,
                total=len(feedback_list)
            )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取反馈列表错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取反馈列表失败")


@router.get("/session/{session_id}")
async def get_session_feedback(session_id: str):
    """获取特定会话的反馈"""
    try:
        with DatabaseManager() as db:
            feedbacks = db.get_feedback_by_session(session_id)
            
            return {
                "session_id": session_id,
                "feedbacks": [
                    {
                        "id": f.id,
                        "feedback_type": f.feedback_type,
                        "rating": f.rating,
                        "comment": f.comment,
                        "created_at": f.created_at.isoformat() if f.created_at else None
                    }
                    for f in feedbacks
                ]
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("获取会话反馈错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="获取会话反馈失败")


@router.put("/{feedback_id}/resolve")
async def resolve_feedback(feedback_id: int, request: Request):
    """标记反馈已解决"""
    try:
        with DatabaseManager() as db:
            feedback = db.mark_feedback_resolved(
                feedback_id,
                user_id=get_current_user_id(request),
            )
            if not feedback:
                raise HTTPException(status_code=404, detail="反馈不存在")
            
            return {
                "message": "反馈已标记为已解决",
                "feedback_id": feedback_id
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("标记反馈已解决错误: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="更新反馈状态失败")

