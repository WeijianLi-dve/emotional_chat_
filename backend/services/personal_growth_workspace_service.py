"""Long-term growth archive, adaptive coach, and self-help practice library."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.database import (
    DatabaseManager,
    GrowthReview,
    GrowthTimelineEvent,
    SelfHelpFavorite,
    SelfHelpPracticeSession,
    SelfHelpPracticeRecord,
    UserContentFavorite,
    UserGrowthCoachState,
)
from backend.services.field_encryption import (
    decrypt_sensitive_field,
    encrypt_sensitive_field,
)
from backend.utils.datetime_utils import utc_isoformat

SELF_HELP_CONTENT = [
    {
        "content_id": "breathing_4_6",
        "title": "4-6 缓慢呼吸",
        "category": "breathing",
        "description": "用较短吸气、较长呼气帮助身体降低紧张感。",
        "duration_seconds": 180,
        "media_type": "guided_audio",
        "instructions": [
            "坐稳或躺下，放松肩颈。",
            "鼻子吸气 4 秒，缓慢呼气 6 秒。",
            "重复十轮，头晕时恢复自然呼吸。",
        ],
    },
    {
        "content_id": "body_scan",
        "title": "身体扫描",
        "category": "meditation",
        "description": "从头到脚观察身体感受，不强行改变。",
        "duration_seconds": 480,
        "media_type": "guided_audio",
        "instructions": [
            "闭上眼睛，感受脚与地面的接触。",
            "依次观察小腿、腹部、肩膀和面部。",
            "遇到紧张时只做一次缓慢呼气。",
        ],
    },
    {
        "content_id": "sleep_wind_down",
        "title": "睡前缓冲",
        "category": "sleep",
        "description": "减少强刺激，给入睡留出过渡时间。",
        "duration_seconds": 600,
        "media_type": "timer",
        "instructions": [
            "调暗灯光并放下工作消息。",
            "完成简单的洗漱和拉伸。",
            "记录明天最重要的一件事后结束。",
        ],
    },
    {
        "content_id": "light_stretch",
        "title": "肩颈舒展",
        "category": "exercise",
        "description": "用轻柔动作缓解久坐后的身体紧张。",
        "duration_seconds": 300,
        "media_type": "guided_video",
        "instructions": [
            "缓慢转动肩膀五次。",
            "轻轻侧屈颈部，每侧保持十秒。",
            "动作不应引起疼痛，不适时停止。",
        ],
    },
    {
        "content_id": "grounding_54321",
        "title": "5-4-3-2-1 感官着陆",
        "category": "grounding",
        "description": "通过五种感官把注意力带回当下。",
        "duration_seconds": 240,
        "media_type": "timer",
        "instructions": [
            "说出 5 个看到的事物。",
            "感受 4 个触碰到的事物。",
            "依次寻找 3 个声音、2 个气味和 1 个味道。",
        ],
    },
    {
        "content_id": "social_connection",
        "title": "联系一个可信任的人",
        "category": "social",
        "description": "准备一句简单、真实的求助或问候。",
        "duration_seconds": 120,
        "media_type": "timer",
        "instructions": [
            "选择一个相对安全、愿意倾听的人。",
            "从“我最近状态不太好，想和你说几句”开始。",
            "不要求自己一次说清全部事情。",
        ],
    },
    {
        "content_id": "mood_template_daily",
        "title": "每日三行情绪记录",
        "category": "journal",
        "description": "用三句话记录今天，不需要完整叙事。",
        "duration_seconds": 180,
        "media_type": "journal",
        "instructions": [
            "今天最明显的感受是：",
            "可能触发它的一件事是：",
            "我现在最需要的是：",
        ],
        "journal_template": "今天最明显的感受是：\n可能触发它的一件事是：\n我现在最需要的是：",
    },
    {
        "content_id": "mood_template_gratitude",
        "title": "三件小事记录",
        "category": "journal",
        "description": "记录三件真实发生的小事，不强迫积极。",
        "duration_seconds": 180,
        "media_type": "journal",
        "instructions": [
            "一件让我稍微放松的小事",
            "一件我完成的事情",
            "一件明天可以更容易做到的小事",
        ],
        "journal_template": "一件让我稍微放松的小事：\n一件我完成的事情：\n一件明天可以更容易做到的小事：",
    },
]


class PersonalGrowthWorkspaceService:
    """Keep all personal-workspace data scoped to the authenticated user."""

    def list_timeline(
        self,
        user_id: str,
        *,
        limit: int = 100,
        start: Optional[str] = None,
        end: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            query = db.db.query(GrowthTimelineEvent).filter(
                GrowthTimelineEvent.user_id == user_id
            )
            if start:
                query = query.filter(
                    GrowthTimelineEvent.event_date >= datetime.fromisoformat(start)
                )
            if end:
                query = query.filter(
                    GrowthTimelineEvent.event_date <= datetime.fromisoformat(end)
                )
            rows = (
                query.order_by(GrowthTimelineEvent.event_date.desc())
                .limit(max(1, min(limit, 500)))
                .all()
            )
            return [self._serialize_event(row) for row in rows]

    def get_archive(
        self,
        user_id: str,
        *,
        granularity: str = "month",
        periods: int = 6,
    ) -> Dict[str, Any]:
        from backend.services.growth_insight_service import growth_insight_service

        trend = growth_insight_service.long_term_trend(
            user_id,
            granularity=granularity,
            periods=periods,
        )
        period_rows = trend.get("periods") or []
        start = period_rows[0]["period_start"] if period_rows else None
        end = period_rows[-1]["period_end"] if period_rows else None
        timeline = self.list_timeline(
            user_id,
            limit=300,
            start=f"{start}T00:00:00" if start else None,
            end=f"{end}T23:59:59" if end else None,
        )
        with DatabaseManager() as db:
            review_query = db.db.query(GrowthReview).filter(
                GrowthReview.user_id == user_id
            )
            if start:
                review_query = review_query.filter(
                    GrowthReview.period_end >= datetime.fromisoformat(start)
                )
            if end:
                review_query = review_query.filter(
                    GrowthReview.period_start <= datetime.fromisoformat(end)
                )
            reviews = [
                {
                    "review_id": row.review_id,
                    "review_type": row.review_type,
                    "period_start": row.period_start.isoformat()
                    if row.period_start
                    else None,
                    "period_end": row.period_end.isoformat()
                    if row.period_end
                    else None,
                    "summary": decrypt_sensitive_field(row.summary) or "",
                    "highlights": decrypt_sensitive_field(row.highlights) or "",
                    "next_focus": decrypt_sensitive_field(row.next_focus) or "",
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in review_query.order_by(GrowthReview.created_at.desc())
                .limit(100)
                .all()
            ]
        themes = {}
        for period in period_rows:
            for key, value in (period.get("themes") or {}).items():
                themes[key] = themes.get(key, 0) + int(value)
        return {
            **trend,
            "timeline_events": timeline,
            "reviews": reviews,
            "aggregated_themes": themes,
        }

    def create_timeline_event(
        self,
        user_id: str,
        *,
        title: str,
        description: str,
        event_type: str,
        tags: List[str],
        event_date: Optional[str],
    ) -> Dict[str, Any]:
        row = GrowthTimelineEvent(
            event_id=f"timeline_{uuid.uuid4().hex}",
            user_id=user_id,
            title=title.strip()[:200],
            description=encrypt_sensitive_field(description.strip()[:5000]),
            event_type=event_type,
            tags=json.dumps(tags[:20], ensure_ascii=False),
            event_date=self._parse_datetime(event_date) or datetime.utcnow(),
        )
        with DatabaseManager() as db:
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_event(row)

    def update_timeline_event(
        self,
        user_id: str,
        event_id: str,
        updates: Dict[str, Any],
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(GrowthTimelineEvent)
                .filter(
                    GrowthTimelineEvent.event_id == event_id,
                    GrowthTimelineEvent.user_id == user_id,
                )
                .first()
            )
            if not row:
                raise LookupError("成长事件不存在")
            if "title" in updates and updates["title"] is not None:
                row.title = str(updates["title"]).strip()[:200]
            if "description" in updates and updates["description"] is not None:
                row.description = encrypt_sensitive_field(
                    str(updates["description"]).strip()[:5000]
                )
            if "event_type" in updates and updates["event_type"]:
                row.event_type = updates["event_type"]
            if "tags" in updates and updates["tags"] is not None:
                row.tags = json.dumps(updates["tags"][:20], ensure_ascii=False)
            if "event_date" in updates:
                row.event_date = (
                    self._parse_datetime(updates.get("event_date"))
                    or row.event_date
                )
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_event(row)

    def delete_timeline_event(self, user_id: str, event_id: str) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(GrowthTimelineEvent)
                .filter(
                    GrowthTimelineEvent.event_id == event_id,
                    GrowthTimelineEvent.user_id == user_id,
                )
                .first()
            )
            if not row:
                return False
            db.db.delete(row)
            db.db.commit()
            return True

    def get_coach_state(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(UserGrowthCoachState)
                .filter(UserGrowthCoachState.user_id == user_id)
                .first()
            )
            if not row:
                return self._default_coach_state()
            if row.mode != "normal" and row.resume_at and row.resume_at <= datetime.utcnow():
                row.mode = "normal"
                row.difficulty_factor = 1.0
                row.note = None
                row.resume_at = None
                row.updated_at = datetime.utcnow()
                db.db.commit()
                db.db.refresh(row)
            return self._serialize_coach_state(row)

    def update_coach_state(
        self,
        user_id: str,
        *,
        mode: str,
        note: str,
        resume_hours: int,
    ) -> Dict[str, Any]:
        factors = {
            "normal": 1.0,
            "tired": 0.65,
            "low_energy": 0.5,
            "recovery": 0.7,
        }
        with DatabaseManager() as db:
            row = (
                db.db.query(UserGrowthCoachState)
                .filter(UserGrowthCoachState.user_id == user_id)
                .first()
            )
            if not row:
                row = UserGrowthCoachState(user_id=user_id)
                db.db.add(row)
            row.mode = mode
            row.difficulty_factor = factors[mode]
            row.note = encrypt_sensitive_field(note.strip()[:2000]) if note else None
            row.resume_at = (
                datetime.utcnow() + timedelta(hours=max(1, min(resume_hours, 168)))
                if mode != "normal"
                else None
            )
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_coach_state(row)

    def list_library(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            favorites = {
                row.content_id
                for row in db.db.query(SelfHelpFavorite)
                .filter(SelfHelpFavorite.user_id == user_id)
                .all()
            }
            unified_favorites = {
                row.resource_id
                for row in db.db.query(UserContentFavorite)
                .filter(
                    UserContentFavorite.user_id == user_id,
                    UserContentFavorite.resource_type == "practice",
                )
                .all()
            }
            records = (
                db.db.query(SelfHelpPracticeRecord)
                .filter(SelfHelpPracticeRecord.user_id == user_id)
                .order_by(SelfHelpPracticeRecord.created_at.desc())
                .limit(200)
                .all()
            )
        history_by_content = {}
        for row in records:
            bucket = history_by_content.setdefault(
                row.content_id,
                {"count": 0, "last_at": None, "ratings": [], "helpful": 0},
            )
            bucket["count"] += 1
            bucket["last_at"] = bucket["last_at"] or utc_isoformat(row.created_at)
            if row.rating is not None:
                bucket["ratings"].append(row.rating)
            if row.helpful:
                bucket["helpful"] += 1
        items = []
        for content in SELF_HELP_CONTENT:
            history = history_by_content.get(
                content["content_id"],
                {"count": 0, "last_at": None, "ratings": [], "helpful": 0},
            )
            ratings = history.get("ratings", [])
            items.append(
                {
                    **content,
                    "favorite": content["content_id"]
                    in favorites
                    | unified_favorites,
                    "history": {
                        "count": history["count"],
                        "last_at": history["last_at"],
                        "average_rating": round(sum(ratings) / len(ratings), 1)
                        if ratings
                        else None,
                        "helpful_count": history["helpful"],
                    },
                }
            )
        return {
            "items": items,
            "categories": sorted({item["category"] for item in items}),
            "recent_records": [
                self._serialize_practice_record(row) for row in records[:30]
            ],
        }

    def toggle_favorite(self, user_id: str, content_id: str) -> Dict[str, Any]:
        content = self._require_content(content_id)
        with DatabaseManager() as db:
            row = (
                db.db.query(SelfHelpFavorite)
                .filter(
                    SelfHelpFavorite.user_id == user_id,
                    SelfHelpFavorite.content_id == content_id,
                )
                .first()
            )
            unified = (
                db.db.query(UserContentFavorite)
                .filter(
                    UserContentFavorite.user_id == user_id,
                    UserContentFavorite.resource_type == "practice",
                    UserContentFavorite.resource_id == content_id,
                )
                .first()
            )
            favorite = not bool(row or unified)
            if row:
                db.db.delete(row)
            if unified:
                db.db.delete(unified)
            if favorite:
                db.db.add(
                    SelfHelpFavorite(
                        favorite_id=f"favorite_{uuid.uuid4().hex}",
                        user_id=user_id,
                        content_id=content_id,
                    )
                )
                db.db.add(
                    UserContentFavorite(
                        favorite_id=f"favorite_{uuid.uuid4().hex}",
                        user_id=user_id,
                        resource_type="practice",
                        resource_id=content_id,
                        title=content.get("title", content_id)[:300],
                        summary=content.get("description", "")[:1000],
                    )
                )
            db.db.commit()
            return {"content_id": content_id, "favorite": favorite}

    def list_practice_sessions(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(SelfHelpPracticeSession)
                .filter(SelfHelpPracticeSession.user_id == user_id)
                .order_by(SelfHelpPracticeSession.updated_at.desc())
                .all()
            )
            now = datetime.utcnow()
            changed = False
            for row in rows:
                if row.status != "running" or not row.deadline_at:
                    continue
                remaining = max(
                    0,
                    int((row.deadline_at - now).total_seconds() + 0.999),
                )
                row.remaining_seconds = min(
                    remaining,
                    max(0, int(row.total_seconds or 0)),
                )
                row.elapsed_seconds = max(
                    0,
                    int(row.total_seconds or 0) - row.remaining_seconds,
                )
                row.status = "paused"
                row.deadline_at = None
                row.updated_at = now
                changed = True
            if changed:
                db.db.commit()
                for row in rows:
                    db.db.refresh(row)
            return {
                "sessions": [
                    self._serialize_practice_session(row) for row in rows
                ]
            }

    def get_practice_session(self, user_id: str) -> Dict[str, Any]:
        sessions = self.list_practice_sessions(user_id)["sessions"]
        return {"session": sessions[0] if sessions else None}

    def save_practice_session(
        self,
        user_id: str,
        *,
        content_id: str,
        total_seconds: int,
        remaining_seconds: int,
        status: str,
        deadline_at: Optional[str],
    ) -> Dict[str, Any]:
        self._require_content(content_id)
        if status not in {"ready", "running", "paused"}:
            raise ValueError("练习计时状态无效")
        total = max(0, min(int(total_seconds), 7200))
        remaining = max(0, min(int(remaining_seconds), total))
        elapsed = max(0, total - remaining)
        now = datetime.utcnow()
        deadline = self._parse_datetime(deadline_at) if status == "running" else None
        if status == "running" and not deadline:
            deadline = now + timedelta(seconds=remaining)
        with DatabaseManager() as db:
            row = (
                db.db.query(SelfHelpPracticeSession)
                .filter(
                    SelfHelpPracticeSession.user_id == user_id,
                    SelfHelpPracticeSession.content_id == content_id,
                )
                .first()
            )
            if not row:
                row = SelfHelpPracticeSession(user_id=user_id)
                db.db.add(row)
            row.content_id = content_id
            row.total_seconds = total
            row.remaining_seconds = remaining
            row.elapsed_seconds = elapsed
            row.status = status
            row.deadline_at = deadline
            row.updated_at = now
            db.db.commit()
            db.db.refresh(row)
            return {"session": self._serialize_practice_session(row)}

    def clear_practice_session(
        self,
        user_id: str,
        *,
        content_id: Optional[str] = None,
    ) -> None:
        with DatabaseManager() as db:
            query = db.db.query(SelfHelpPracticeSession).filter(
                SelfHelpPracticeSession.user_id == user_id
            )
            if content_id:
                query = query.filter(
                    SelfHelpPracticeSession.content_id == content_id
                )
            rows = query.all()
            for row in rows:
                db.db.delete(row)
            if rows:
                db.db.commit()

    def record_practice(
        self,
        user_id: str,
        *,
        content_id: str,
        duration_seconds: int,
        completed: bool,
        rating: Optional[int],
        helpful: Optional[bool],
        feedback: str,
    ) -> Dict[str, Any]:
        self._require_content(content_id)
        row = SelfHelpPracticeRecord(
            record_id=f"practice_{uuid.uuid4().hex}",
            user_id=user_id,
            content_id=content_id,
            duration_seconds=max(0, min(duration_seconds, 7200)),
            completed=completed,
            rating=rating,
            helpful=helpful,
            feedback=encrypt_sensitive_field(feedback.strip()[:2000])
            if feedback
            else None,
        )
        with DatabaseManager() as db:
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_practice_record(row)

    def list_practice_history(
        self,
        user_id: str,
        *,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(SelfHelpPracticeRecord)
                .filter(SelfHelpPracticeRecord.user_id == user_id)
                .order_by(SelfHelpPracticeRecord.created_at.desc())
                .limit(max(1, min(limit, 500)))
                .all()
            )
            return [self._serialize_practice_record(row) for row in rows]

    @staticmethod
    def _serialize_event(row: GrowthTimelineEvent) -> Dict[str, Any]:
        try:
            tags = json.loads(row.tags or "[]")
        except (TypeError, json.JSONDecodeError):
            tags = []
        return {
            "event_id": row.event_id,
            "event_type": row.event_type,
            "title": row.title,
            "description": decrypt_sensitive_field(row.description) or "",
            "tags": tags if isinstance(tags, list) else [],
            "event_date": row.event_date.isoformat() if row.event_date else None,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }

    @staticmethod
    def _serialize_practice_record(row: SelfHelpPracticeRecord) -> Dict[str, Any]:
        content = next(
            (
                item
                for item in SELF_HELP_CONTENT
                if item["content_id"] == row.content_id
            ),
            None,
        )
        return {
            "record_id": row.record_id,
            "content_id": row.content_id,
            "content_title": content["title"] if content else row.content_id,
            "duration_seconds": row.duration_seconds,
            "completed": bool(row.completed),
            "rating": row.rating,
            "helpful": row.helpful,
            "feedback": decrypt_sensitive_field(row.feedback) or "",
            "created_at": utc_isoformat(row.created_at),
        }

    @staticmethod
    def _serialize_practice_session(
        row: SelfHelpPracticeSession,
    ) -> Dict[str, Any]:
        return {
            "content_id": row.content_id,
            "total_seconds": int(row.total_seconds or 0),
            "remaining_seconds": int(row.remaining_seconds or 0),
            "elapsed_seconds": int(row.elapsed_seconds or 0),
            "status": row.status,
            "deadline_at": utc_isoformat(row.deadline_at),
            "updated_at": utc_isoformat(row.updated_at),
        }

    @staticmethod
    def _serialize_coach_state(row: UserGrowthCoachState) -> Dict[str, Any]:
        labels = {
            "normal": "常规",
            "tired": "今天有点累",
            "low_energy": "今天状态不好",
            "recovery": "恢复模式",
        }
        return {
            "mode": row.mode or "normal",
            "mode_label": labels.get(row.mode or "normal", "常规"),
            "difficulty_factor": float(row.difficulty_factor or 1.0),
            "note": decrypt_sensitive_field(row.note) or "",
            "resume_at": row.resume_at.isoformat() if row.resume_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }

    @staticmethod
    def _default_coach_state() -> Dict[str, Any]:
        return {
            "mode": "normal",
            "mode_label": "常规",
            "difficulty_factor": 1.0,
            "note": "",
            "resume_at": None,
            "updated_at": None,
        }

    @staticmethod
    def _require_content(content_id: str) -> Dict[str, Any]:
        content = next(
            (
                item
                for item in SELF_HELP_CONTENT
                if item["content_id"] == content_id
            ),
            None,
        )
        if not content:
            raise LookupError("自助内容不存在")
        return content

    @staticmethod
    def _parse_datetime(value: Optional[str]) -> Optional[datetime]:
        if not value:
            return None
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(
            tzinfo=None
        )


personal_growth_workspace_service = PersonalGrowthWorkspaceService()
