"""User-owned emotion calendar and growth-plan tracking."""

from __future__ import annotations

import calendar
import json
import uuid
from collections import Counter, defaultdict
from datetime import date as date_type
from datetime import datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import func

from backend.database import (
    DatabaseManager,
    ChatMessage,
    EmotionAnalysis,
    GrowthPlan,
    GrowthPlanCheckin,
    GrowthReminder,
    GrowthReview,
    MoodJournalEntry,
    CarePreference,
)
from backend.services.field_encryption import (
    decrypt_sensitive_field,
    encrypt_sensitive_field,
)
from backend.services.notification_service import notification_service
from backend.services.web_push_service import web_push_service
from backend.utils.datetime_utils import utc_isoformat


EMOTION_LABELS = {
    "joy": "开心",
    "happy": "开心",
    "calm": "平静",
    "neutral": "平静",
    "sadness": "低落",
    "sad": "低落",
    "anxiety": "焦虑",
    "anxious": "焦虑",
    "fear": "紧张",
    "anger": "生气",
}


def _normalize_emotion(value: Optional[str]) -> str:
    mood = (value or "").strip()
    return EMOTION_LABELS.get(mood.lower(), mood)


# 成长模块的所有查询都从当前 user_id 出发。
# 计划、日记、打卡、提醒和回顾不接受客户端指定其他用户 ID。
# 敏感文字通过 field_encryption 加密，序列化时再统一解密。
class GrowthService:
    def emotion_calendar(
        self,
        user_id: str,
        *,
        year: int,
        month: int,
    ) -> Dict[str, Any]:
        local_tz = ZoneInfo("Asia/Shanghai")
        start_local = datetime(year, month, 1, tzinfo=local_tz)
        last_day = calendar.monthrange(year, month)[1]
        end_local = start_local + timedelta(days=last_day)
        start = start_local.astimezone(timezone.utc).replace(tzinfo=None)
        end = end_local.astimezone(timezone.utc).replace(tzinfo=None)
        local_start = start_local.replace(tzinfo=None)
        local_end = end_local.replace(tzinfo=None)
        with DatabaseManager() as db:
            chat_messages = (
                db.db.query(ChatMessage)
                .filter(
                    ChatMessage.user_id == user_id,
                    ChatMessage.role == "user",
                    ChatMessage.created_at >= start,
                    ChatMessage.created_at < end,
                )
                .order_by(ChatMessage.created_at.asc())
                .all()
            )
            legacy_emotions = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= start,
                    EmotionAnalysis.created_at < end,
                )
                .order_by(EmotionAnalysis.created_at.asc())
                .all()
            )
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= local_start,
                    GrowthPlanCheckin.checkin_date < local_end,
                )
                .all()
            )
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= start,
                    MoodJournalEntry.created_at < end,
                )
                .all()
            )

        chat_message_ids = {item.id for item in chat_messages}
        records = [
            {
                "created_at": item.created_at,
                "emotion": item.emotion or "neutral",
                "intensity": float(item.emotion_intensity or 5.0),
                "source": "chat_message",
            }
            for item in chat_messages
        ]
        records.extend(
            {
                "created_at": item.created_at,
                "emotion": item.emotion or "neutral",
                "intensity": float(item.intensity or 5.0),
                "source": "legacy_analysis",
            }
            for item in legacy_emotions
            if not item.message_id or item.message_id not in chat_message_ids
        )

        grouped = defaultdict(list)
        for item in records:
            item_date = item["created_at"]
            if item_date.tzinfo is None:
                item_date = item_date.replace(tzinfo=timezone.utc)
            local_date = item_date.astimezone(local_tz).date().isoformat()
            grouped[local_date].append(item)
        checkin_grouped = defaultdict(list)
        for item in checkins:
            checkin_grouped[item.checkin_date.date().isoformat()].append(item)
        journal_grouped = defaultdict(list)
        for item in journals:
            item_date = item.created_at
            if item_date.tzinfo is None:
                item_date = item_date.replace(tzinfo=timezone.utc)
            journal_grouped[
                item_date.astimezone(local_tz).date().isoformat()
            ].append(item)

        days = []
        for day_number in range(1, last_day + 1):
            date_value = f"{year:04d}-{month:02d}-{day_number:02d}"
            rows = grouped.get(date_value, [])
            counts = Counter((row["emotion"] or "neutral") for row in rows)
            avg_intensity = (
                round(
                    sum(float(row["intensity"] or 0) for row in rows) / len(rows),
                    2,
                )
                if rows
                else 0
            )
            dominant_emotion, emotion_mix = self._calendar_dominant_emotion(rows)
            day_checkins = checkin_grouped.get(date_value, [])
            day_journals = journal_grouped.get(date_value, [])
            checkin_mood_counts = Counter(
                mood
                for mood in (_normalize_emotion(item.mood) for item in day_checkins)
                if mood
            )
            days.append(
                {
                    "date": date_value,
                    "analysis_count": len(rows),
                    "average_intensity": avg_intensity,
                    "dominant_emotion": dominant_emotion,
                    "emotion_mix": emotion_mix,
                    "mixed_emotion": len(emotion_mix) > 1,
                    "emotions": dict(counts),
                    "emotion_source": "chat_messages_primary",
                    "checkins": len(day_checkins),
                    "checkin_moods": dict(checkin_mood_counts),
                    "checkin_dominant_emotion": (
                        checkin_mood_counts.most_common(1)[0][0]
                        if checkin_mood_counts
                        else None
                    ),
                    "journal_entries": len(day_journals),
                    "journal_moods": dict(
                        Counter(item.mood or "neutral" for item in day_journals)
                    ),
                    "progress": (
                        round(
                            sum(float(item.progress or 0) for item in day_checkins)
                            / len(day_checkins),
                            1,
                        )
                        if day_checkins
                        else None
                    ),
                }
            )

        active_days = sum(
            1
            for item in days
            if item["analysis_count"] or item["checkins"] or item["journal_entries"]
        )
        overall_checkin_mood_counts = Counter()
        for rows in checkin_grouped.values():
            overall_checkin_mood_counts.update(
                mood
                for mood in (_normalize_emotion(item.mood) for item in rows)
                if mood
            )
        dominant_overall, _ = self._calendar_dominant_emotion(records)
        if not dominant_overall and overall_checkin_mood_counts:
            dominant_overall = overall_checkin_mood_counts.most_common(1)[0][0]
        return {
            "year": year,
            "month": month,
            "active_days": active_days,
            "total_analyses": len(records),
            "average_intensity": (
                round(
                    sum(float(item["intensity"] or 0) for item in records)
                    / len(records),
                    2,
                )
                if records
                else 0
            ),
            "dominant_emotion": dominant_overall,
            "emotion_method": "non_calm_intensity_sum",
            "days": days,
        }

    def emotion_calendar_day(
        self,
        user_id: str,
        *,
        date_value: str,
    ) -> Dict[str, Any]:
        """Return one user-owned calendar day and its decrypted journal notes."""
        try:
            target_day = date_type.fromisoformat(date_value)
        except (TypeError, ValueError) as exc:
            raise ValueError("日期格式应为 YYYY-MM-DD") from exc

        calendar_data = self.emotion_calendar(
            user_id,
            year=target_day.year,
            month=target_day.month,
        )
        day_payload = next(
            (
                item
                for item in calendar_data["days"]
                if item["date"] == target_day.isoformat()
            ),
            None,
        )
        if day_payload is None:
            raise ValueError("日期不在可查询的日历范围内")

        local_tz = ZoneInfo("Asia/Shanghai")
        start_local = datetime.combine(
            target_day,
            time.min,
            tzinfo=local_tz,
        )
        start = start_local.astimezone(timezone.utc).replace(tzinfo=None)
        end = (
            (start_local + timedelta(days=1))
            .astimezone(timezone.utc)
            .replace(tzinfo=None)
        )
        with DatabaseManager() as db:
            journal_rows = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= start,
                    MoodJournalEntry.created_at < end,
                )
                .order_by(MoodJournalEntry.created_at.desc())
                .all()
            )
        return {
            **day_payload,
            "journals": [
                self._serialize_journal(row) for row in journal_rows
            ],
        }

    @staticmethod
    def _calendar_dominant_emotion(records):
        """Pick a meaningful daily emotion from current chat messages."""
        if not records:
            return None, []
        calm = {"neutral", "calm", "平静"}
        non_calm = [
            item
            for item in records
            if str(item.get("emotion") or "").strip().lower() not in calm
        ]
        candidates = non_calm or records
        intensity_scores = Counter()
        counts = Counter()
        for item in candidates:
            emotion = str(item.get("emotion") or "neutral")
            counts[emotion] += 1
            intensity_scores[emotion] += max(
                1.0,
                float(item.get("intensity") or 5.0),
            )
        ordered = sorted(
            counts,
            key=lambda emotion: (
                intensity_scores[emotion],
                counts[emotion],
            ),
            reverse=True,
        )
        mix = [
            {
                "emotion": emotion,
                "count": counts[emotion],
                "total_intensity": round(intensity_scores[emotion], 2),
            }
            for emotion in ordered[:3]
        ]
        return ordered[0], mix

    def create_journal_entry(
        self,
        user_id: str,
        *,
        mood: str,
        intensity: int,
        note: str,
        tags: List[str],
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        row = MoodJournalEntry(
            entry_id=f"journal_{uuid.uuid4().hex}",
            user_id=user_id,
            mood=mood.strip()[:50],
            intensity=max(1, min(int(intensity), 10)),
            note=encrypt_sensitive_field(note.strip()[:5000]),
            tags=json.dumps(tags[:20], ensure_ascii=False),
            created_at=now,
        )
        with DatabaseManager() as db:
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_journal(row)

    def list_journal_entries(
        self,
        user_id: str,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(MoodJournalEntry)
                .filter(MoodJournalEntry.user_id == user_id)
                .order_by(MoodJournalEntry.created_at.desc())
                .limit(max(1, min(limit, 300)))
                .all()
            )
            return [self._serialize_journal(row) for row in rows]

    def weekly_report(self, user_id: str, week_start: Optional[str] = None) -> Dict[str, Any]:
        if week_start:
            start = datetime.fromisoformat(week_start)
        else:
            now = datetime.utcnow()
            start = datetime(now.year, now.month, now.day) - timedelta(
                days=now.weekday()
            )
        end = start + timedelta(days=7)
        with DatabaseManager() as db:
            emotions = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= start,
                    EmotionAnalysis.created_at < end,
                )
                .all()
            )
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= start,
                    MoodJournalEntry.created_at < end,
                )
                .all()
            )
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= start,
                    GrowthPlanCheckin.checkin_date < end,
                )
                .all()
            )
        counts = Counter([item.emotion or "neutral" for item in emotions])
        counts.update([item.mood or "neutral" for item in journals])
        average_intensity = (
            round(
                (
                    sum(float(item.intensity or 0) for item in emotions)
                    + sum(float(item.intensity or 0) for item in journals)
                )
                / max(1, len(emotions) + len(journals)),
                1,
            )
            if emotions or journals
            else 0
        )
        dominant = counts.most_common(1)[0][0] if counts else None
        checkin_count = len(checkins)
        return {
            "week_start": start.date().isoformat(),
            "week_end": (end - timedelta(days=1)).date().isoformat(),
            "journal_entries": len(journals),
            "emotion_records": len(emotions),
            "checkins": checkin_count,
            "average_intensity": average_intensity,
            "dominant_emotion": dominant,
            "emotion_distribution": dict(counts),
            "average_progress": (
                round(sum(float(item.progress or 0) for item in checkins) / checkin_count, 1)
                if checkin_count
                else 0
            ),
            "summary": self._weekly_summary(
                dominant,
                average_intensity,
                checkin_count,
                len(journals),
            ),
        }

    @staticmethod
    def _weekly_summary(
        dominant: Optional[str],
        intensity: float,
        checkins: int,
        journal_entries: int,
    ) -> str:
        if not dominant and not checkins and not journal_entries:
            return "本周还没有记录，可以从一次简短的日记或打卡开始。"
        parts = []
        if dominant:
            parts.append(
                f"本周较常出现的情绪是「{EMOTION_LABELS.get(dominant, dominant)}」，"
                f"平均强度 {intensity:.1f}/10。"
            )
        if checkins:
            parts.append(f"完成 {checkins} 次成长打卡。")
        if journal_entries:
            parts.append(f"写下了 {journal_entries} 篇心情日记。")
        parts.append("回看时只关注真实变化，不需要追求每天都状态很好。")
        return "".join(parts)

    def create_review(
        self,
        user_id: str,
        *,
        period_start: str,
        period_end: str,
        review_type: str,
        summary: str,
        highlights: str,
        next_focus: str,
    ) -> Dict[str, Any]:
        row = GrowthReview(
            review_id=f"review_{uuid.uuid4().hex}",
            user_id=user_id,
            period_start=datetime.fromisoformat(period_start),
            period_end=datetime.fromisoformat(period_end),
            review_type=review_type,
            summary=encrypt_sensitive_field(summary[:5000]),
            highlights=encrypt_sensitive_field(highlights[:5000]),
            next_focus=encrypt_sensitive_field(next_focus[:3000]),
        )
        with DatabaseManager() as db:
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_review(row)

    def list_reviews(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(GrowthReview)
                .filter(GrowthReview.user_id == user_id)
                .order_by(GrowthReview.created_at.desc())
                .all()
            )
            return [self._serialize_review(row) for row in rows]

    def list_plans(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            plans = (
                db.db.query(GrowthPlan)
                .filter(GrowthPlan.user_id == user_id)
                .order_by(GrowthPlan.created_at.desc())
                .all()
            )
            results = []
            for plan in plans:
                checkins = (
                    db.db.query(GrowthPlanCheckin)
                    .filter(
                        GrowthPlanCheckin.user_id == user_id,
                        GrowthPlanCheckin.plan_id == plan.plan_id,
                    )
                    .order_by(GrowthPlanCheckin.checkin_date.desc())
                    .all()
                )
                results.append(self._serialize_plan(plan, checkins))
        # Older versions allowed multiple active plans with the same title.
        # Keep the most developed one visible while preserving other records.
        visible_by_key = {}
        open_titles = set()
        for plan in results:
            status = plan.get("status") or "unknown"
            title_key = " ".join(
                (plan.get("title") or "").strip().casefold().split()
            )
            if status in {"active", "paused"}:
                group_key = f"open:{title_key}"
                open_titles.add(title_key)
            else:
                created_date = str(plan.get("created_at") or "")[:10]
                group_key = f"{status}:{title_key}:{created_date}"
            current = visible_by_key.get(group_key)
            if current is None:
                visible_by_key[group_key] = plan
                continue
            current_score = (
                int(current.get("checkin_count") or 0),
                str(current.get("updated_at") or ""),
            )
            candidate_score = (
                int(plan.get("checkin_count") or 0),
                str(plan.get("updated_at") or ""),
            )
            if candidate_score > current_score:
                visible_by_key[group_key] = plan
        visible = [
            plan
            for plan in visible_by_key.values()
            if not (
                plan.get("status") not in {"active", "paused"}
                and " ".join(
                    (plan.get("title") or "").strip().casefold().split()
                )
                in open_titles
            )
        ]
        visible.sort(
            key=lambda item: str(item.get("updated_at") or ""),
            reverse=True,
        )
        return visible

    def create_plan(
        self,
        user_id: str,
        *,
        title: str,
        goal: str,
        motivation: str,
        target_date: Optional[str],
        weekly_target: int,
    ) -> Dict[str, Any]:
        normalized_title = " ".join(title.strip().casefold().split())
        plan = GrowthPlan(
            plan_id=f"growth_{uuid.uuid4().hex}",
            user_id=user_id,
            title=title.strip()[:200],
            goal=goal.strip(),
            motivation=motivation.strip(),
            target_date=self._parse_date(target_date),
            weekly_target=max(1, min(int(weekly_target), 21)),
            status="active",
            difficulty_level=self._difficulty_level(
                max(1, min(int(weekly_target), 21))
            ),
        )
        with DatabaseManager() as db:
            existing = (
                db.db.query(GrowthPlan)
                .filter(
                    GrowthPlan.user_id == user_id,
                    GrowthPlan.status != "archived",
                )
                .all()
            )
            if any(
                " ".join((item.title or "").strip().casefold().split())
                == normalized_title
                for item in existing
            ):
                raise ValueError(
                    "已存在同名成长计划，请直接查看或继续使用该计划；"
                    "仅归档后才可重新创建。"
                )
            db.db.add(plan)
            db.db.commit()
            db.db.refresh(plan)
            return self._serialize_plan(plan, [])

    def update_plan(
        self,
        user_id: str,
        plan_id: str,
        updates: Dict[str, Any],
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            plan = self._get_owned_plan(db.db, user_id, plan_id)
            if "title" in updates and updates["title"] is not None:
                plan.title = str(updates["title"]).strip()[:200]
            if "goal" in updates and updates["goal"] is not None:
                plan.goal = str(updates["goal"]).strip()
            if "motivation" in updates and updates["motivation"] is not None:
                plan.motivation = str(updates["motivation"]).strip()
            if "target_date" in updates:
                plan.target_date = self._parse_date(updates.get("target_date"))
            if "weekly_target" in updates:
                plan.weekly_target = max(
                    1, min(int(updates["weekly_target"]), 21)
                )
                plan.difficulty_level = self._difficulty_level(plan.weekly_target)
            if "adaptive_difficulty" in updates:
                plan.adaptive_difficulty = bool(updates["adaptive_difficulty"])
            if "status" in updates and updates["status"] in {
                "active",
                "paused",
                "completed",
                "archived",
            }:
                plan.status = updates["status"]
                plan.completed_at = (
                    datetime.utcnow() if plan.status == "completed" else None
                )
            db.db.commit()
            db.db.refresh(plan)
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.plan_id == plan_id,
                )
                .order_by(GrowthPlanCheckin.checkin_date.desc())
                .all()
            )
            return self._serialize_plan(plan, checkins)

    def add_checkin(
        self,
        user_id: str,
        plan_id: str,
        *,
        progress: int,
        mood: str,
        note: str,
        incomplete_reason: str = "",
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            plan = self._get_owned_plan(db.db, user_id, plan_id)
            existing = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.plan_id == plan_id,
                    func.date(GrowthPlanCheckin.checkin_date) == now.date().isoformat(),
                )
                .first()
            )
            if existing:
                existing.progress = max(0, min(int(progress), 100))
                existing.mood = mood.strip()[:50]
                existing.note = encrypt_sensitive_field(note.strip()[:2000])
                existing.incomplete_reason = encrypt_sensitive_field(
                    incomplete_reason.strip()[:1000]
                )
                checkin = existing
            else:
                checkin = GrowthPlanCheckin(
                    checkin_id=f"checkin_{uuid.uuid4().hex}",
                    plan_id=plan_id,
                    user_id=user_id,
                    progress=max(0, min(int(progress), 100)),
                    mood=mood.strip()[:50],
                    note=encrypt_sensitive_field(note.strip()[:2000]),
                    incomplete_reason=encrypt_sensitive_field(
                        incomplete_reason.strip()[:1000]
                    ),
                    checkin_date=now,
                )
                db.db.add(checkin)
            if progress >= 100:
                plan.status = "completed"
                plan.completed_at = now
            self._adapt_difficulty(plan, progress, bool(incomplete_reason))
            db.db.commit()
            return {
                "checkin_id": checkin.checkin_id,
                "plan_id": plan_id,
                "progress": checkin.progress,
                "mood": checkin.mood,
                "note": decrypt_sensitive_field(checkin.note) or "",
                "incomplete_reason": decrypt_sensitive_field(
                    checkin.incomplete_reason
                )
                or "",
                "difficulty_level": plan.difficulty_level or "standard",
                "weekly_target": plan.weekly_target,
                "checkin_date": utc_isoformat(checkin.checkin_date),
            }

    def create_or_update_reminder(
        self,
        user_id: str,
        plan_id: str,
        *,
        schedule_time: str,
        frequency: str,
        enabled: bool,
        quiet_start: str = "22:00",
        quiet_end: str = "08:00",
        external_channel: str = "in_app",
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            plan = self._get_owned_plan(db.db, user_id, plan_id)
            reminder = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.user_id == user_id,
                    GrowthReminder.plan_id == plan.plan_id,
                )
                .first()
            )
            if reminder is None:
                reminder = GrowthReminder(
                    reminder_id=f"reminder_{uuid.uuid4().hex}",
                    user_id=user_id,
                    plan_id=plan_id,
                )
                db.db.add(reminder)
            reminder.schedule_time = schedule_time
            reminder.frequency = frequency
            reminder.enabled = enabled
            reminder.quiet_start = quiet_start
            reminder.quiet_end = quiet_end
            reminder.external_channel = external_channel
            reminder.status = "pending" if enabled else "disabled"
            reminder.next_remind_at = (
                self._next_remind_at(schedule_time, frequency)
                if enabled
                else None
            )
            db.db.commit()
            db.db.refresh(reminder)
            return self._serialize_reminder(reminder, plan.title)

    def list_reminders(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(GrowthReminder)
                .filter(GrowthReminder.user_id == user_id)
                .order_by(GrowthReminder.created_at.desc())
                .all()
            )
            titles = {
                plan.plan_id: plan.title
                for plan in db.db.query(GrowthPlan)
                .filter(GrowthPlan.user_id == user_id)
                .all()
            }
            return [
                self._serialize_reminder(row, titles.get(row.plan_id))
                for row in rows
            ]

    def cancel_reminder(self, user_id: str, reminder_id: str) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.reminder_id == reminder_id,
                    GrowthReminder.user_id == user_id,
                )
                .first()
            )
            if not row:
                return False
            row.enabled = False
            row.status = "cancelled"
            row.next_remind_at = None
            db.db.commit()
            return True

    def snooze_reminder(
        self,
        user_id: str,
        reminder_id: str,
        *,
        minutes: int,
    ) -> Dict[str, Any]:
        """Snooze for 5-1440 minutes while still respecting quiet hours."""
        minutes = max(5, min(int(minutes), 1440))
        now = datetime.utcnow()
        target = now + timedelta(minutes=minutes)
        with DatabaseManager() as db:
            row = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.reminder_id == reminder_id,
                    GrowthReminder.user_id == user_id,
                    GrowthReminder.enabled == True,
                )
                .first()
            )
            if not row:
                return {}
            target = self._respect_quiet_hours(
                target,
                row.quiet_start,
                row.quiet_end,
            )
            row.snooze_until = target
            row.next_remind_at = target
            row.status = "pending"
            db.db.commit()
            plan = (
                db.db.query(GrowthPlan)
                .filter(
                    GrowthPlan.plan_id == row.plan_id,
                    GrowthPlan.user_id == user_id,
                )
                .first()
            )
            return self._serialize_reminder(row, plan.title if plan else None)

    def reminder_delivery_stats(
        self,
        user_id: str,
        *,
        days: int = 30,
    ) -> Dict[str, Any]:
        return notification_service.growth_reminder_stats(user_id, days=days)

    def process_due_reminders(self) -> int:
        now = datetime.utcnow()
        changed = 0
        with DatabaseManager() as db:
            rows = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.enabled == True,
                    GrowthReminder.status == "pending",
                    GrowthReminder.next_remind_at <= now,
                )
                .limit(100)
                .all()
            )
            for row in rows:
                pref = (
                    db.db.query(CarePreference)
                    .filter(CarePreference.user_id == row.user_id)
                    .first()
                )
                if pref and not pref.growth_reminders_enabled:
                    continue
                if pref and pref.paused_until and pref.paused_until > now:
                    row.next_remind_at = pref.paused_until
                    continue
                effective_due = row.next_remind_at
                if row.snooze_until and row.snooze_until > effective_due:
                    effective_due = row.snooze_until
                if effective_due and effective_due > now:
                    row.next_remind_at = effective_due
                    continue
                quiet_target = self._respect_quiet_hours(
                    now,
                    row.quiet_start,
                    row.quiet_end,
                )
                if quiet_target > now:
                    row.next_remind_at = quiet_target
                    continue
                notification_service.deliver_growth_reminder(
                    user_id=row.user_id,
                    reminder_id=row.reminder_id,
                    channel=row.external_channel or "in_app",
                )
                web_push_service.send_to_user(
                    row.user_id,
                    title="心屿成长提醒",
                    body="现在可以记录一次进度，完成多少都可以。",
                    data={"type": "growth_reminder", "reminder_id": row.reminder_id},
                )
                # External delivery is best-effort. The durable in-app queue is
                # still ready so a missing SMTP/SMS provider cannot hide a reminder.
                row.status = "ready"
                row.snooze_until = None
                row.last_sent_at = now
                if row.frequency == "daily":
                    row.next_remind_at = self._next_remind_at(
                        row.schedule_time,
                        "daily",
                    )
                elif row.frequency == "weekly":
                    row.next_remind_at = self._next_remind_at(
                        row.schedule_time,
                        "weekly",
                    )
                else:
                    row.enabled = False
                changed += 1
            db.db.commit()
        return changed

    def blocker_patterns(
        self,
        user_id: str,
        *,
        days: int = 90,
    ) -> Dict[str, Any]:
        """Classify encrypted incomplete reasons without exposing raw entries."""
        days = max(14, min(int(days), 730))
        since = datetime.utcnow() - timedelta(days=days)
        with DatabaseManager() as db:
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= since,
                    GrowthPlanCheckin.progress < 100,
                )
                .order_by(GrowthPlanCheckin.checkin_date.asc())
                .all()
            )
        counts = Counter()
        monthly = defaultdict(lambda: Counter())
        classified = 0
        for item in checkins:
            raw_reason = decrypt_sensitive_field(item.incomplete_reason) or ""
            if not raw_reason.strip():
                continue
            classified += 1
            categories = self._classify_blocker(raw_reason)
            for category in categories:
                counts[category] += 1
                monthly[item.checkin_date.strftime("%Y-%m")][category] += 1
        recommendations = {
            "task_too_large": "把计划拆成 5-10 分钟即可完成的动作，并降低单次目标。",
            "sleep_insufficient": "优先设置固定的睡前缓冲时段，暂缓高强度任务。",
            "time_constraint": "把提醒移到更稳定的时间，并允许当日最小版本打卡。",
            "low_mood": "把目标切换为恢复性行动，情绪持续低落时联系可信任的人。",
            "health": "先照顾身体状态；不适持续或加重时寻求专业帮助。",
            "forgot": "使用稍后提醒和外部推送，并把提醒放在日常固定节点。",
            "motivation": "重新确认计划意义，允许降低难度或暂停后重启。",
            "other": "继续记录更具体的原因，系统会随样本增加调整模式识别。",
        }
        patterns = [
            {
                "category": category,
                "label": self._blocker_label(category),
                "count": count,
                "share": round(count / max(1, classified), 4),
                "recommendation": recommendations.get(category, ""),
            }
            for category, count in counts.most_common()
        ]
        trend = [
            {
                "month": month,
                "counts": dict(values),
                "top_blocker": values.most_common(1)[0][0] if values else None,
            }
            for month, values in sorted(monthly.items())
        ]
        return {
            "window_days": days,
            "incomplete_checkins": len(checkins),
            "reason_coverage": round(classified / max(1, len(checkins)), 4),
            "detected_patterns": patterns,
            "monthly_trend": trend,
            "recommendations": [
                pattern["recommendation"]
                for pattern in patterns[:3]
                if pattern["recommendation"]
            ],
            "privacy_note": "仅返回分类后的聚合模式，不返回原始未完成原因。",
        }

    def get_due_reminders(self, user_id: str) -> List[Dict[str, Any]]:
        self.process_due_reminders()
        with DatabaseManager() as db:
            rows = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.user_id == user_id,
                    GrowthReminder.status == "ready",
                )
                .order_by(GrowthReminder.last_sent_at.asc())
                .limit(10)
                .all()
            )
            titles = {
                plan.plan_id: plan.title
                for plan in db.db.query(GrowthPlan)
                .filter(GrowthPlan.user_id == user_id)
                .all()
            }
            for row in rows:
                row.status = "delivered"
                if row.enabled:
                    row.status = "pending"
            db.db.commit()
            return [
                self._serialize_reminder(row, titles.get(row.plan_id))
                for row in rows
            ]

    @staticmethod
    def _get_owned_plan(db, user_id: str, plan_id: str) -> GrowthPlan:
        plan = (
            db.query(GrowthPlan)
            .filter(
                GrowthPlan.plan_id == plan_id,
                GrowthPlan.user_id == user_id,
            )
            .first()
        )
        if not plan:
            raise LookupError("成长计划不存在")
        return plan

    @staticmethod
    def _difficulty_level(weekly_target: int) -> str:
        if weekly_target <= 2:
            return "gentle"
        if weekly_target <= 5:
            return "standard"
        return "challenging"

    @classmethod
    def _adapt_difficulty(
        cls,
        plan: GrowthPlan,
        progress: int,
        has_incomplete_reason: bool,
    ) -> None:
        if not plan.adaptive_difficulty:
            return
        previous = int(plan.weekly_target or 3)
        if progress < 50 and has_incomplete_reason and previous > 1:
            plan.weekly_target = previous - 1
        elif progress >= 100 and previous < 7:
            plan.weekly_target = previous + 1
        plan.difficulty_level = cls._difficulty_level(plan.weekly_target)

    @staticmethod
    def _next_remind_at(schedule_time: str, frequency: str) -> datetime:
        hour, minute = [int(value) for value in schedule_time.split(":", 1)]
        timezone = ZoneInfo("Asia/Shanghai")
        local_now = datetime.now(timezone)
        target = local_now.replace(
            hour=hour,
            minute=minute,
            second=0,
            microsecond=0,
        )
        if frequency == "weekly" and target <= local_now:
            target += timedelta(days=7)
        elif target <= local_now:
            target += timedelta(days=1)
        return target.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)

    @staticmethod
    def _respect_quiet_hours(
        target: datetime,
        quiet_start: Optional[str],
        quiet_end: Optional[str],
    ) -> datetime:
        """Move a UTC-naive target outside an overnight quiet-hour window."""
        if not quiet_start or not quiet_end:
            return target
        try:
            start_hour, start_minute = [int(v) for v in quiet_start.split(":", 1)]
            end_hour, end_minute = [int(v) for v in quiet_end.split(":", 1)]
        except (TypeError, ValueError):
            return target
        timezone = ZoneInfo("Asia/Shanghai")
        local = target.replace(tzinfo=ZoneInfo("UTC")).astimezone(timezone)
        start_minutes = start_hour * 60 + start_minute
        end_minutes = end_hour * 60 + end_minute
        current_minutes = local.hour * 60 + local.minute
        in_quiet = (
            start_minutes <= current_minutes < end_minutes
            if start_minutes < end_minutes
            else current_minutes >= start_minutes or current_minutes < end_minutes
        )
        if not in_quiet:
            return target
        end_local = local.replace(
            hour=end_hour,
            minute=end_minute,
            second=0,
            microsecond=0,
        )
        if end_local <= local:
            end_local += timedelta(days=1)
        return end_local.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)

    @staticmethod
    def _classify_blocker(reason: str) -> List[str]:
        """Rule-based multi-label blocker detection over a private free-text note."""
        text = (reason or "").lower()
        rules = {
            "task_too_large": (
                "任务太大",
                "任务太难",
                "目标太高",
                "太复杂",
                "做不到",
                "困难",
                "压力太大",
            ),
            "sleep_insufficient": (
                "睡眠不足",
                "没睡好",
                "睡不够",
                "失眠",
                "熬夜",
                "太困",
                "睡眠",
            ),
            "time_constraint": (
                "时间不足",
                "没时间",
                "太忙",
                "加班",
                "来不及",
                "没空",
            ),
            "low_mood": (
                "情绪低落",
                "心情不好",
                "焦虑",
                "没动力",
                "不想做",
                "低落",
            ),
            "health": (
                "身体不适",
                "生病",
                "疼痛",
                "不舒服",
                "头疼",
                "感冒",
            ),
            "forgot": ("忘记", "忘了", "没记住"),
            "motivation": ("没意义", "没兴趣", "不想坚持", "缺乏动力"),
        }
        categories = [
            category
            for category, keywords in rules.items()
            if any(keyword in text for keyword in keywords)
        ]
        return categories or ["other"]

    @staticmethod
    def _blocker_label(category: str) -> str:
        return {
            "task_too_large": "任务过大",
            "sleep_insufficient": "睡眠不足",
            "time_constraint": "时间不足",
            "low_mood": "情绪低落",
            "health": "身体不适",
            "forgot": "忘记执行",
            "motivation": "动力不足",
            "other": "其他原因",
        }.get(category, "其他原因")

    @staticmethod
    def _parse_date(value: Optional[str]) -> Optional[datetime]:
        if not value:
            return None
        return datetime.fromisoformat(value)

    @staticmethod
    def _serialize_plan(plan: GrowthPlan, checkins: List[GrowthPlanCheckin]):
        latest = checkins[0] if checkins else None
        return {
            "plan_id": plan.plan_id,
            "title": plan.title,
            "goal": plan.goal,
            "motivation": plan.motivation,
            "status": plan.status,
            "start_date": utc_isoformat(plan.start_date),
            "target_date": utc_isoformat(plan.target_date),
            "weekly_target": plan.weekly_target,
            "difficulty_level": plan.difficulty_level or "standard",
            "adaptive_difficulty": bool(plan.adaptive_difficulty),
            "latest_progress": latest.progress if latest else 0,
            "latest_mood": latest.mood if latest else None,
            "checkin_count": len(checkins),
            "last_checkin_at": utc_isoformat(latest.checkin_date) if latest else None,
            "created_at": utc_isoformat(plan.created_at),
            "updated_at": utc_isoformat(plan.updated_at),
            "completed_at": utc_isoformat(plan.completed_at),
        }

    @staticmethod
    def _serialize_reminder(row: GrowthReminder, plan_title: Optional[str]):
        return {
            "reminder_id": row.reminder_id,
            "plan_id": row.plan_id,
            "plan_title": plan_title,
            "schedule_time": row.schedule_time,
            "frequency": row.frequency,
            "quiet_start": row.quiet_start or "22:00",
            "quiet_end": row.quiet_end or "08:00",
            "external_channel": row.external_channel or "in_app",
            "enabled": bool(row.enabled),
            "status": row.status,
            "next_remind_at": utc_isoformat(row.next_remind_at),
            "snooze_until": utc_isoformat(row.snooze_until),
            "last_sent_at": utc_isoformat(row.last_sent_at),
            "created_at": utc_isoformat(row.created_at),
        }

    @staticmethod
    def _serialize_journal(row: MoodJournalEntry):
        return {
            "entry_id": row.entry_id,
            "mood": row.mood,
            "intensity": row.intensity,
            "note": decrypt_sensitive_field(row.note) or "",
            "tags": json.loads(row.tags or "[]"),
            "created_at": utc_isoformat(row.created_at),
        }

    @staticmethod
    def _serialize_review(row: GrowthReview):
        return {
            "review_id": row.review_id,
            "period_start": utc_isoformat(row.period_start),
            "period_end": utc_isoformat(row.period_end),
            "review_type": row.review_type,
            "summary": decrypt_sensitive_field(row.summary) or "",
            "highlights": decrypt_sensitive_field(row.highlights) or "",
            "next_focus": decrypt_sensitive_field(row.next_focus) or "",
            "created_at": utc_isoformat(row.created_at),
        }


growth_service = GrowthService()
