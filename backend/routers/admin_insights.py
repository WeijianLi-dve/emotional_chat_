"""Admin visual analytics for emotion, funnel, risk, and model cost."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Query, Request

from backend.auth.access import require_roles
from backend.database import (
    ChatMessage,
    ChatSession,
    CrisisEvent,
    DatabaseManager,
    EmotionAnalysis,
    ModelUsageRecord,
    ResponseEvaluation,
    User,
    UserFeedback,
)


router = APIRouter(prefix="/admin/insights", tags=["管理端数据洞察"])

# 为避免 SQLite/MySQL 日期函数差异，这里将明细读入 Python 后聚合。
# 漏斗只统计仍存在于 users 表的用户，避免历史测试数据造成转化率大于 100%。
# 风险热力图固定使用最近 7 天，其余指标由 days 参数控制。


@router.get("/overview")
async def get_insights_overview(
    request: Request,
    days: int = Query(30, ge=7, le=180),
):
    require_roles(request, "admin", "super_admin")
    now = datetime.utcnow()
    since = now - timedelta(days=days)
    dates = [(since + timedelta(days=index)).date() for index in range(days)]
    risk_dates = [(now - timedelta(days=index)).date() for index in range(6, -1, -1)]

    with DatabaseManager() as db:
        emotions = (
            db.db.query(EmotionAnalysis)
            .filter(EmotionAnalysis.created_at >= since)
            .all()
        )
        users_total = db.db.query(User).count()
        known_user_ids = {
            value for (value,) in db.db.query(User.user_id).all() if value
        }
        session_users = {
            value for (value,) in db.db.query(ChatSession.user_id).distinct().all() if value
        }
        message_counts = Counter()
        for user_id, in db.db.query(ChatMessage.user_id).all():
            if user_id:
                message_counts[user_id] += 1
        session_users &= known_user_ids
        sustained_users = {
            user_id
            for user_id, count in message_counts.items()
            if count >= 2 and user_id in known_user_ids
        }
        feedback_users = {
            value for (value,) in db.db.query(UserFeedback.user_id).distinct().all() if value
        } & known_user_ids
        evaluation_users = {
            value
            for (value,) in db.db.query(ResponseEvaluation.user_id).distinct().all()
            if value
        } & known_user_ids
        crisis_events = (
            db.db.query(CrisisEvent)
            .filter(CrisisEvent.created_at >= now - timedelta(days=7))
            .all()
        )
        usage_rows = (
            db.db.query(ModelUsageRecord)
            .filter(ModelUsageRecord.created_at >= since)
            .all()
        )

    emotion_by_date = defaultdict(list)
    emotion_counts = Counter()
    for row in emotions:
        date_key = row.created_at.date().isoformat()
        emotion_by_date[date_key].append(float(row.intensity or 0))
        emotion_counts[row.emotion or "neutral"] += 1

    emotion_trends = []
    for date_value in dates:
        values = emotion_by_date.get(date_value.isoformat(), [])
        emotion_trends.append(
            {
                "date": date_value.isoformat(),
                "count": len(values),
                "average_intensity": (
                    round(sum(values) / len(values), 2) if values else 0
                ),
            }
        )

    risk_matrix = [
        {
            "date": date_value.isoformat(),
            "hours": [0 for _ in range(24)],
            "total": 0,
            "critical": 0,
        }
        for date_value in risk_dates
    ]
    risk_index = {item["date"]: item for item in risk_matrix}
    for event in crisis_events:
        key = event.created_at.date().isoformat()
        if key not in risk_index:
            continue
        cell = risk_index[key]
        cell["hours"][event.created_at.hour] += 1
        cell["total"] += 1
        if event.risk_level == "critical":
            cell["critical"] += 1

    cost_by_date = defaultdict(float)
    tokens_by_date = defaultdict(int)
    cost_by_model = defaultdict(float)
    model_calls = Counter()
    total_input_tokens = 0
    total_output_tokens = 0
    total_cost = 0.0
    for row in usage_rows:
        key = row.created_at.date().isoformat()
        cost = float(row.estimated_cost or 0)
        input_tokens = int(row.input_tokens or 0)
        output_tokens = int(row.output_tokens or 0)
        cost_by_date[key] += cost
        tokens_by_date[key] += input_tokens + output_tokens
        cost_by_model[row.model or "unknown"] += cost
        model_calls[row.model or "unknown"] += 1
        total_input_tokens += input_tokens
        total_output_tokens += output_tokens
        total_cost += cost

    return {
        "period_days": days,
        "generated_at": now.isoformat(),
        "emotion_trends": {
            "series": emotion_trends,
            "distribution": [
                {"emotion": emotion, "count": count}
                for emotion, count in emotion_counts.most_common()
            ],
        },
        "funnel": [
            {"key": "registered", "label": "注册用户", "count": users_total},
            {"key": "conversation", "label": "开始对话", "count": len(session_users)},
            {"key": "sustained", "label": "持续对话", "count": len(sustained_users)},
            {"key": "feedback", "label": "提交反馈", "count": len(feedback_users)},
            {
                "key": "evaluation",
                "label": "完成评估",
                "count": len(evaluation_users),
            },
        ],
        "risk_heatmap": {
            "dates": [item["date"] for item in risk_matrix],
            "cells": risk_matrix,
            "total_events": sum(item["total"] for item in risk_matrix),
            "critical_events": sum(item["critical"] for item in risk_matrix),
        },
        "model_cost": {
            "series": [
                {
                    "date": date_value.isoformat(),
                    "cost": round(cost_by_date.get(date_value.isoformat(), 0), 6),
                    "tokens": tokens_by_date.get(date_value.isoformat(), 0),
                }
                for date_value in dates
            ],
            "by_model": [
                {
                    "model": model,
                    "calls": model_calls[model],
                    "cost": round(cost, 6),
                }
                for model, cost in sorted(
                    cost_by_model.items(),
                    key=lambda item: item[1],
                    reverse=True,
                )
            ],
            "totals": {
                "calls": len(usage_rows),
                "input_tokens": total_input_tokens,
                "output_tokens": total_output_tokens,
                "estimated_cost": round(total_cost, 6),
            },
        },
    }
