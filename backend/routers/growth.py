"""User-facing emotion calendar and growth-plan APIs."""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic.v1 import BaseModel, Field

from backend.auth.access import get_current_user_id
from backend.services.growth_service import growth_service
from backend.services.growth_insight_service import growth_insight_service
from backend.services.personal_growth_workspace_service import (
    personal_growth_workspace_service,
)


router = APIRouter(prefix="/growth", tags=["情绪日历与成长计划"])

# 路由层只负责协议校验和调用 service。
# user_id 永远来自 JWT request state，客户端不能指定其他用户。
# 周报 LLM 生成通过线程池执行，避免阻塞 FastAPI 事件循环。


class GrowthPlanCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    goal: str = Field("", max_length=3000)
    motivation: str = Field("", max_length=2000)
    target_date: Optional[str] = None
    weekly_target: int = Field(3, ge=1, le=21)


class GrowthPlanUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    goal: Optional[str] = Field(None, max_length=3000)
    motivation: Optional[str] = Field(None, max_length=2000)
    target_date: Optional[str] = None
    weekly_target: Optional[int] = Field(None, ge=1, le=21)
    status: Optional[str] = Field(None, pattern=r"^(active|paused|completed|archived)$")
    adaptive_difficulty: Optional[bool] = None


class GrowthCheckinRequest(BaseModel):
    progress: int = Field(..., ge=0, le=100)
    mood: str = Field("", max_length=50)
    note: str = Field("", max_length=2000)
    incomplete_reason: str = Field("", max_length=1000)


class JournalCreateRequest(BaseModel):
    mood: str = Field(..., min_length=1, max_length=50)
    intensity: int = Field(5, ge=1, le=10)
    note: str = Field("", max_length=5000)
    tags: list[str] = []


class GrowthReviewCreateRequest(BaseModel):
    period_start: str
    period_end: str
    review_type: str = Field("stage", pattern=r"^(weekly|stage|monthly)$")
    summary: str = Field("", max_length=5000)
    highlights: str = Field("", max_length=5000)
    next_focus: str = Field("", max_length=3000)


class WeeklyInsightRequest(BaseModel):
    week_start: Optional[str] = None
    use_llm: bool = True


class GrowthReminderRequest(BaseModel):
    schedule_time: str = Field(..., pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    frequency: str = Field("daily", pattern=r"^(once|daily|weekly)$")
    enabled: bool = True
    quiet_start: str = Field("22:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str = Field("08:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    external_channel: str = Field(
        "in_app",
        pattern=r"^(in_app|email|sms)$",
    )


class GrowthReminderSnoozeRequest(BaseModel):
    minutes: int = Field(30, ge=5, le=1440)


class RecommendationFeedbackRequest(BaseModel):
    signal: str = Field(
        ...,
        pattern=r"^(accepted|dismissed|helpful|not_helpful|not_for_me)$",
    )


class GrowthTimelineEventRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field("", max_length=5000)
    event_type: str = Field("event", pattern=r"^(event|sleep|exercise|social|work|mood|milestone)$")
    tags: list[str] = []
    event_date: Optional[str] = None


class GrowthTimelineEventUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=5000)
    event_type: Optional[str] = Field(
        None,
        pattern=r"^(event|sleep|exercise|social|work|mood|milestone)$",
    )
    tags: Optional[list[str]] = None
    event_date: Optional[str] = None


class GrowthCoachStateRequest(BaseModel):
    mode: str = Field(..., pattern=r"^(normal|tired|low_energy|recovery)$")
    note: str = Field("", max_length=2000)
    resume_hours: int = Field(24, ge=1, le=168)


class SelfHelpPracticeRequest(BaseModel):
    duration_seconds: int = Field(0, ge=0, le=7200)
    completed: bool = True
    rating: Optional[int] = Field(None, ge=1, le=5)
    helpful: Optional[bool] = None
    feedback: str = Field("", max_length=2000)


class SelfHelpPracticeSessionRequest(BaseModel):
    content_id: str = Field(..., min_length=1, max_length=100)
    total_seconds: int = Field(..., ge=0, le=7200)
    remaining_seconds: int = Field(..., ge=0, le=7200)
    elapsed_seconds: int = Field(0, ge=0, le=7200)
    status: str = Field(..., pattern=r"^(ready|running|paused)$")
    deadline_at: Optional[str] = None


@router.get("/calendar")
async def get_emotion_calendar(
    request: Request,
    year: int,
    month: int,
):
    if not 1 <= month <= 12:
        raise HTTPException(status_code=422, detail="月份必须在 1-12 之间")
    return growth_service.emotion_calendar(
        get_current_user_id(request),
        year=year,
        month=month,
    )


@router.get("/calendar/day")
async def get_emotion_calendar_day(
    request: Request,
    date: str,
):
    try:
        return growth_service.emotion_calendar_day(
            get_current_user_id(request),
            date_value=date,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/plans")
async def list_growth_plans(request: Request):
    return {"plans": growth_service.list_plans(get_current_user_id(request))}


@router.post("/plans")
async def create_growth_plan(payload: GrowthPlanCreateRequest, request: Request):
    try:
        return growth_service.create_plan(
            get_current_user_id(request),
            **payload.dict(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.patch("/plans/{plan_id}")
async def update_growth_plan(
    plan_id: str,
    payload: GrowthPlanUpdateRequest,
    request: Request,
):
    try:
        return growth_service.update_plan(
            get_current_user_id(request),
            plan_id,
            payload.dict(exclude_unset=True),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/plans/{plan_id}/checkins")
async def create_growth_checkin(
    plan_id: str,
    payload: GrowthCheckinRequest,
    request: Request,
):
    try:
        return growth_service.add_checkin(
            get_current_user_id(request),
            plan_id,
            **payload.dict(),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/journal")
async def list_journal_entries(request: Request, limit: int = 100):
    return {
        "entries": growth_service.list_journal_entries(
            get_current_user_id(request),
            limit,
        )
    }


@router.post("/journal")
async def create_journal_entry(payload: JournalCreateRequest, request: Request):
    return growth_service.create_journal_entry(
        get_current_user_id(request),
        **payload.dict(),
    )


@router.get("/weekly-report")
async def get_weekly_report(
    request: Request,
    week_start: Optional[str] = None,
):
    try:
        return growth_service.weekly_report(
            get_current_user_id(request),
            week_start,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="周报起始日期格式无效") from exc


@router.get("/reviews")
async def list_growth_reviews(request: Request):
    return {
        "reviews": growth_service.list_reviews(get_current_user_id(request))
    }


@router.post("/reviews")
async def create_growth_review(
    payload: GrowthReviewCreateRequest,
    request: Request,
):
    try:
        return growth_service.create_review(
            get_current_user_id(request),
            **payload.dict(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="回顾日期格式无效") from exc


@router.post("/weekly-insight")
async def generate_weekly_insight(
    payload: WeeklyInsightRequest,
    request: Request,
):
    try:
        return await asyncio.to_thread(
            growth_insight_service.weekly_insight,
            get_current_user_id(request),
            week_start=payload.week_start,
            use_llm=payload.use_llm,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="周报日期格式无效") from exc


@router.get("/recommendations")
async def get_growth_recommendations(request: Request, days: int = 30):
    return growth_insight_service.recommend(
        get_current_user_id(request),
        days=max(7, min(days, 90)),
    )


@router.post("/recommendations/{category}/feedback")
async def submit_recommendation_feedback(
    category: str,
    payload: RecommendationFeedbackRequest,
    request: Request,
):
    try:
        return growth_insight_service.record_recommendation_feedback(
            get_current_user_id(request),
            category=category,
            signal=payload.signal,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/trends")
async def get_long_term_trends(
    request: Request,
    granularity: str = "month",
    periods: int = 6,
):
    try:
        return growth_insight_service.long_term_trend(
            get_current_user_id(request),
            granularity=granularity,
            periods=max(2, min(periods, 12)),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/archive")
async def get_growth_archive(
    request: Request,
    granularity: str = "month",
    periods: int = 6,
):
    try:
        return personal_growth_workspace_service.get_archive(
            get_current_user_id(request),
            granularity=granularity,
            periods=max(2, min(periods, 24)),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/timeline")
async def list_growth_timeline(
    request: Request,
    limit: int = 100,
    start: Optional[str] = None,
    end: Optional[str] = None,
):
    try:
        return {
            "events": personal_growth_workspace_service.list_timeline(
                get_current_user_id(request),
                limit=limit,
                start=start,
                end=end,
            )
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="日期格式无效") from exc


@router.post("/timeline")
async def create_growth_timeline_event(
    payload: GrowthTimelineEventRequest,
    request: Request,
):
    try:
        return personal_growth_workspace_service.create_timeline_event(
            get_current_user_id(request),
            **payload.dict(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="日期格式无效") from exc


@router.patch("/timeline/{event_id}")
async def update_growth_timeline_event(
    event_id: str,
    payload: GrowthTimelineEventUpdateRequest,
    request: Request,
):
    try:
        return personal_growth_workspace_service.update_timeline_event(
            get_current_user_id(request),
            event_id,
            payload.dict(exclude_unset=True),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="日期格式无效") from exc


@router.delete("/timeline/{event_id}")
async def delete_growth_timeline_event(event_id: str, request: Request):
    if not personal_growth_workspace_service.delete_timeline_event(
        get_current_user_id(request),
        event_id,
    ):
        raise HTTPException(status_code=404, detail="成长事件不存在")
    return {"message": "成长事件已删除", "event_id": event_id}


@router.get("/coach/state")
async def get_growth_coach_state(request: Request):
    return personal_growth_workspace_service.get_coach_state(
        get_current_user_id(request)
    )


@router.put("/coach/state")
async def update_growth_coach_state(
    payload: GrowthCoachStateRequest,
    request: Request,
):
    return personal_growth_workspace_service.update_coach_state(
        get_current_user_id(request),
        **payload.dict(),
    )


@router.get("/library")
async def get_self_help_library(request: Request):
    return personal_growth_workspace_service.list_library(
        get_current_user_id(request)
    )


@router.get("/library/practice-session")
async def get_self_help_practice_session(request: Request):
    return personal_growth_workspace_service.get_practice_session(
        get_current_user_id(request)
    )


@router.get("/library/practice-sessions")
async def list_self_help_practice_sessions(request: Request):
    return personal_growth_workspace_service.list_practice_sessions(
        get_current_user_id(request)
    )


@router.put("/library/practice-session")
async def save_self_help_practice_session(
    payload: SelfHelpPracticeSessionRequest,
    request: Request,
):
    try:
        return personal_growth_workspace_service.save_practice_session(
            get_current_user_id(request),
            content_id=payload.content_id,
            total_seconds=payload.total_seconds,
            remaining_seconds=payload.remaining_seconds,
            status=payload.status,
            deadline_at=payload.deadline_at,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete("/library/practice-session")
async def clear_self_help_practice_session(
    request: Request,
    content_id: Optional[str] = None,
):
    personal_growth_workspace_service.clear_practice_session(
        get_current_user_id(request),
        content_id=content_id,
    )
    return {"cleared": True}


@router.post("/library/{content_id}/favorite")
async def toggle_self_help_favorite(content_id: str, request: Request):
    try:
        return personal_growth_workspace_service.toggle_favorite(
            get_current_user_id(request),
            content_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/library/{content_id}/practice")
async def record_self_help_practice(
    content_id: str,
    payload: SelfHelpPracticeRequest,
    request: Request,
):
    try:
        return personal_growth_workspace_service.record_practice(
            get_current_user_id(request),
            content_id=content_id,
            **payload.dict(),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/library/history")
async def get_self_help_practice_history(request: Request, limit: int = 100):
    return {
        "records": personal_growth_workspace_service.list_practice_history(
            get_current_user_id(request),
            limit=limit,
        )
    }


@router.get("/blockers")
async def get_incomplete_reason_patterns(
    request: Request,
    days: int = 90,
):
    return growth_service.blocker_patterns(
        get_current_user_id(request),
        days=days,
    )


@router.post("/plans/{plan_id}/reminder")
async def upsert_growth_reminder(
    plan_id: str,
    payload: GrowthReminderRequest,
    request: Request,
):
    try:
        return growth_service.create_or_update_reminder(
            get_current_user_id(request),
            plan_id,
            **payload.dict(),
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/reminders")
async def list_growth_reminders(request: Request):
    return {
        "reminders": growth_service.list_reminders(get_current_user_id(request))
    }


@router.delete("/reminders/{reminder_id}")
async def cancel_growth_reminder(reminder_id: str, request: Request):
    if not growth_service.cancel_reminder(
        get_current_user_id(request),
        reminder_id,
    ):
        raise HTTPException(status_code=404, detail="提醒不存在")
    return {"message": "提醒已取消", "reminder_id": reminder_id}


@router.get("/reminders/due")
async def get_due_growth_reminders(request: Request):
    return {
        "reminders": growth_service.get_due_reminders(
            get_current_user_id(request)
        )
    }


@router.post("/reminders/{reminder_id}/snooze")
async def snooze_growth_reminder(
    reminder_id: str,
    payload: GrowthReminderSnoozeRequest,
    request: Request,
):
    reminder = growth_service.snooze_reminder(
        get_current_user_id(request),
        reminder_id,
        minutes=payload.minutes,
    )
    if not reminder:
        raise HTTPException(status_code=404, detail="提醒不存在或已停用")
    return reminder


@router.get("/reminders/stats")
async def get_growth_reminder_stats(request: Request, days: int = 30):
    return growth_service.reminder_delivery_stats(
        get_current_user_id(request),
        days=max(1, min(days, 365)),
    )
