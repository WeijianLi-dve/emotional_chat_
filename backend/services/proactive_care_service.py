"""Durable, consented, quiet-hour-aware in-app proactive care."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from backend.database import CarePreference, DatabaseManager, ProactiveCareTask
from backend.utils.datetime_utils import utc_isoformat
from backend.services.web_push_service import web_push_service


DEFAULT_TIMEZONE = "Asia/Shanghai"

# 主动关怀任务生命周期：pending -> ready -> delivered/cancelled。
# 调度时检查用户开关、免打扰、时区和每日上限。
# 外部渠道失败不应阻止应用内通知，但必须写入投递审计。


def _parse_hm(value: str, fallback: str):
    try:
        hour, minute = value.split(":", 1)
        return int(hour), int(minute)
    except Exception:
        hour, minute = fallback.split(":", 1)
        return int(hour), int(minute)


class ProactiveCareService:
    def get_preferences(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            pref = (
                db.db.query(CarePreference)
                .filter(CarePreference.user_id == user_id)
                .first()
            )
            if pref is None:
                pref = CarePreference(
                    user_id=user_id,
                    enabled=False,
                    quiet_start="22:00",
                    quiet_end="08:00",
                    daily_limit=2,
                    timezone=DEFAULT_TIMEZONE,
                    channel="in_app",
                    growth_reminders_enabled=True,
                    weekly_review_enabled=True,
                )
                db.db.add(pref)
                db.db.commit()
                db.db.refresh(pref)
            return self._serialize_pref(pref)

    def update_preferences(self, user_id: str, **updates) -> Dict[str, Any]:
        self.get_preferences(user_id)
        allowed = {
            "enabled",
            "quiet_start",
            "quiet_end",
            "daily_limit",
            "timezone",
            "channel",
            "growth_reminders_enabled",
            "weekly_review_enabled",
        }
        with DatabaseManager() as db:
            pref = (
                db.db.query(CarePreference)
                .filter(CarePreference.user_id == user_id)
                .first()
            )
            for key, value in updates.items():
                if key in allowed and value is not None:
                    setattr(pref, key, value)
            pref.daily_limit = max(0, min(int(pref.daily_limit or 0), 10))
            if updates.get("weekly_review_enabled") is False:
                weekly_tasks = (
                    db.db.query(ProactiveCareTask)
                    .filter(
                        ProactiveCareTask.user_id == user_id,
                        ProactiveCareTask.task_type == "weekly_review",
                        ProactiveCareTask.status.in_(("pending", "ready")),
                    )
                    .all()
                )
                for task in weekly_tasks:
                    task.status = "cancelled"
            db.db.commit()
            db.db.refresh(pref)
            return self._serialize_pref(pref)

    def pause_care(self, user_id: str, *, minutes: int = 0) -> Dict[str, Any]:
        pref = self.get_preferences(user_id)
        minutes = max(0, min(int(minutes), 10080))
        with DatabaseManager() as db:
            row = (
                db.db.query(CarePreference)
                .filter(CarePreference.user_id == user_id)
                .first()
            )
            row.paused_until = (
                datetime.utcnow() + timedelta(minutes=minutes)
                if minutes
                else None
            )
            db.db.commit()
            db.db.refresh(row)
            return {
                **self._serialize_pref(row),
                "minutes": minutes,
            }

    def ensure_weekly_review_task(
        self,
        user_id: str,
    ) -> Optional[Dict[str, Any]]:
        pref = self.get_preferences(user_id)
        if not pref["enabled"] or not pref["weekly_review_enabled"]:
            return None

        now = datetime.utcnow()
        with DatabaseManager() as db:
            existing = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.user_id == user_id,
                    ProactiveCareTask.task_type == "weekly_review",
                    ProactiveCareTask.status.in_(("pending", "ready")),
                )
                .order_by(ProactiveCareTask.scheduled_at.asc())
                .first()
            )
            if existing:
                return self._serialize_task(existing)

            latest_delivered = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.user_id == user_id,
                    ProactiveCareTask.task_type == "weekly_review",
                    ProactiveCareTask.status == "delivered",
                )
                .order_by(ProactiveCareTask.delivered_at.desc())
                .first()
            )
            scheduled_at = self._next_weekly_review_time(now, pref)
            if latest_delivered and latest_delivered.delivered_at:
                earliest_next = latest_delivered.delivered_at + timedelta(days=7)
                scheduled_at = max(scheduled_at, earliest_next)
            if pref.get("paused_until"):
                try:
                    paused_until = datetime.fromisoformat(
                        str(pref["paused_until"]).replace("Z", "+00:00")
                    ).replace(tzinfo=None)
                    scheduled_at = max(scheduled_at, paused_until)
                except (TypeError, ValueError):
                    pass

            task = ProactiveCareTask(
                task_id=f"care_{uuid.uuid4().hex}",
                user_id=user_id,
                session_id=None,
                task_type="weekly_review",
                message="本周“什么对我有帮助”回顾已经准备好，随时可以看看。",
                scheduled_at=scheduled_at,
                status="pending",
            )
            db.db.add(task)
            db.db.commit()
            db.db.refresh(task)
            return self._serialize_task(task)

    def schedule_continuity_reminder(
        self,
        *,
        user_id: str,
        source_memory_id: str,
        message: str,
        delay_hours: int = 24,
    ) -> Dict[str, Any]:
        pref = self.get_preferences(user_id)
        delay_hours = max(1, min(int(delay_hours), 168))
        scheduled_at = self._respect_quiet_hours(
            datetime.utcnow() + timedelta(hours=delay_hours),
            pref,
        )
        with DatabaseManager() as db:
            existing = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.user_id == user_id,
                    ProactiveCareTask.task_type == "continuity_reminder",
                    ProactiveCareTask.message == message,
                    ProactiveCareTask.status == "pending",
                )
                .first()
            )
            if existing:
                existing.scheduled_at = scheduled_at
                task = existing
            else:
                task = ProactiveCareTask(
                    task_id=f"care_{uuid.uuid4().hex}",
                    user_id=user_id,
                    session_id=None,
                    task_type="continuity_reminder",
                    message=message,
                    scheduled_at=scheduled_at,
                    status="pending",
                )
                db.db.add(task)
            db.db.commit()
            db.db.refresh(task)
            return {
                **self._serialize_task(task),
                "source_memory_id": source_memory_id,
            }

    def schedule_followup(
        self,
        *,
        user_id: str,
        session_id: str,
        emotion: str,
        intensity: float,
    ) -> Optional[Dict[str, Any]]:
        pref = self.get_preferences(user_id)
        if not pref["enabled"]:
            return None
        with DatabaseManager() as db:
            existing = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.user_id == user_id,
                    ProactiveCareTask.status.in_(("pending", "ready")),
                )
                .first()
            )
            if existing:
                return None
            delay = timedelta(hours=2 if intensity >= 8 else 24)
            scheduled_at = self._respect_quiet_hours(
                datetime.utcnow() + delay,
                pref,
            )
            task = ProactiveCareTask(
                task_id=f"care_{uuid.uuid4().hex}",
                user_id=user_id,
                session_id=session_id,
                task_type="emotional_follow_up",
                message=(
                    "想轻轻问候一下：刚才那段时间对你来说不太容易，"
                    "现在还愿意聊聊你的状态吗？"
                ),
                scheduled_at=scheduled_at,
                status="pending",
            )
            db.db.add(task)
            db.db.commit()
            db.db.refresh(task)
            return self._serialize_task(task)

    def process_due_tasks(self) -> int:
        now = datetime.utcnow()
        changed = 0
        with DatabaseManager() as db:
            tasks = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.status == "pending",
                    ProactiveCareTask.scheduled_at <= now,
                )
                .limit(100)
                .all()
            )
            for task in tasks:
                pref = (
                    db.db.query(CarePreference)
                    .filter(CarePreference.user_id == task.user_id)
                    .first()
                )
                if not pref or not pref.enabled:
                    if not pref or task.task_type != "continuity_reminder":
                        task.status = "cancelled"
                        changed += 1
                        continue
                if (
                    task.task_type == "weekly_review"
                    and not pref.weekly_review_enabled
                ):
                    task.status = "cancelled"
                    changed += 1
                    continue
                pref_data = self._serialize_pref(pref)
                if pref.paused_until and pref.paused_until > now:
                    task.scheduled_at = pref.paused_until
                    changed += 1
                    continue
                if self._is_quiet_now(pref_data):
                    task.scheduled_at = self._respect_quiet_hours(now, pref_data)
                    changed += 1
                    continue
                todays_count = self._todays_delivery_count(db.db, task.user_id)
                if todays_count >= pref.daily_limit:
                    task.scheduled_at = now + timedelta(days=1)
                    changed += 1
                    continue
                task.status = "ready"
                changed += 1
            db.db.commit()
        return changed

    def get_ready_notifications(self, user_id: str) -> List[Dict[str, Any]]:
        from backend.services.notification_service import notification_service

        self.ensure_weekly_review_task(user_id)
        self.process_due_tasks()
        now = datetime.utcnow()
        delivery_snapshots = []
        with DatabaseManager() as db:
            pref = (
                db.db.query(CarePreference)
                .filter(CarePreference.user_id == user_id)
                .first()
            )
            if pref and pref.paused_until and pref.paused_until > now:
                return []
            tasks = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.user_id == user_id,
                    ProactiveCareTask.status == "ready",
                )
                .order_by(ProactiveCareTask.scheduled_at.asc())
                .limit(10)
                .all()
            )
            result = []
            for task in tasks:
                task.status = "delivered"
                task.delivered_at = now
                serialized = self._serialize_task(task)
                result.append(serialized)
                delivery_snapshots.append(
                    {
                        "task_id": task.task_id,
                        "message": task.message,
                        "channel": (pref.channel if pref else "in_app"),
                        "task_type": task.task_type,
                        "session_id": task.session_id,
                    }
                )
            db.db.commit()
        for item, snapshot in zip(result, delivery_snapshots):
            item["delivery"] = notification_service.deliver_care_task(
                user_id=user_id,
                task_id=snapshot["task_id"],
                message=snapshot["message"] or "",
                channel=snapshot["channel"],
            )
            item["web_push"] = web_push_service.send_to_user(
                user_id,
                title="心屿的问候",
                body=snapshot["message"],
                data={
                    "type": "care",
                    "task_id": snapshot["task_id"],
                    "task_type": snapshot["task_type"],
                    "session_id": snapshot["session_id"],
                    "notification_id": (item.get("delivery") or {}).get(
                        "notification_id"
                    ),
                },
            )
        return result

    def list_tasks(self, user_id: str, limit: int = 30) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            tasks = (
                db.db.query(ProactiveCareTask)
                .filter(ProactiveCareTask.user_id == user_id)
                .order_by(ProactiveCareTask.created_at.desc())
                .limit(max(1, min(limit, 100)))
                .all()
            )
            return [self._serialize_task(task) for task in tasks]

    def cancel_task(self, user_id: str, task_id: str) -> bool:
        with DatabaseManager() as db:
            task = (
                db.db.query(ProactiveCareTask)
                .filter(
                    ProactiveCareTask.task_id == task_id,
                    ProactiveCareTask.user_id == user_id,
                )
                .first()
            )
            if not task:
                return False
            task.status = "cancelled"
            db.db.commit()
            return True

    @staticmethod
    def _todays_delivery_count(db, user_id: str) -> int:
        start = datetime.utcnow() - timedelta(hours=24)
        return (
            db.query(ProactiveCareTask)
            .filter(
                ProactiveCareTask.user_id == user_id,
                ProactiveCareTask.status.in_(("ready", "delivered")),
                ProactiveCareTask.updated_at >= start,
            )
            .count()
        )

    @staticmethod
    def _is_quiet_now(pref: Dict[str, Any]) -> bool:
        try:
            tz = ZoneInfo(pref.get("timezone") or DEFAULT_TIMEZONE)
        except Exception:
            tz = ZoneInfo(DEFAULT_TIMEZONE)
        local_now = datetime.now(tz)
        current = local_now.hour * 60 + local_now.minute
        start_h, start_m = _parse_hm(pref.get("quiet_start", "22:00"), "22:00")
        end_h, end_m = _parse_hm(pref.get("quiet_end", "08:00"), "08:00")
        start = start_h * 60 + start_m
        end = end_h * 60 + end_m
        if start == end:
            return False
        if start < end:
            return start <= current < end
        return current >= start or current < end

    def _respect_quiet_hours(self, value: datetime, pref: Dict[str, Any]) -> datetime:
        try:
            tz = ZoneInfo(pref.get("timezone") or DEFAULT_TIMEZONE)
        except Exception:
            tz = ZoneInfo(DEFAULT_TIMEZONE)
        local = value.replace(tzinfo=ZoneInfo("UTC")).astimezone(tz)
        start_h, start_m = _parse_hm(pref.get("quiet_start", "22:00"), "22:00")
        end_h, end_m = _parse_hm(pref.get("quiet_end", "08:00"), "08:00")
        current = local.hour * 60 + local.minute
        start = start_h * 60 + start_m
        end = end_h * 60 + end_m
        is_quiet = (
            start <= current < end
            if start < end
            else current >= start or current < end
        )
        if is_quiet:
            target = local.replace(hour=end_h, minute=end_m, second=0, microsecond=0)
            if target <= local:
                target += timedelta(days=1)
            local = target
        return local.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)

    @staticmethod
    def _next_weekly_review_time(
        value: datetime,
        pref: Dict[str, Any],
    ) -> datetime:
        try:
            tz = ZoneInfo(pref.get("timezone") or DEFAULT_TIMEZONE)
        except Exception:
            tz = ZoneInfo(DEFAULT_TIMEZONE)
        local = value.replace(tzinfo=ZoneInfo("UTC")).astimezone(tz)
        days_ahead = (7 - local.weekday()) % 7
        target = (local + timedelta(days=days_ahead)).replace(
            hour=9,
            minute=0,
            second=0,
            microsecond=0,
        )
        if target <= local:
            target += timedelta(days=7)
        return target.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)

    @staticmethod
    def _serialize_pref(pref: CarePreference):
        return {
            "user_id": pref.user_id,
            "enabled": bool(pref.enabled),
            "quiet_start": pref.quiet_start,
            "quiet_end": pref.quiet_end,
            "daily_limit": pref.daily_limit,
            "timezone": pref.timezone,
            "channel": pref.channel,
            "paused_until": utc_isoformat(pref.paused_until),
            "growth_reminders_enabled": bool(
                pref.growth_reminders_enabled
            ),
            "weekly_review_enabled": bool(pref.weekly_review_enabled),
        }

    @staticmethod
    def _serialize_task(task: ProactiveCareTask):
        return {
            "task_id": task.task_id,
            "user_id": task.user_id,
            "session_id": task.session_id,
            "task_type": task.task_type,
            "message": task.message,
            "scheduled_at": utc_isoformat(task.scheduled_at),
            "status": task.status,
            "delivered_at": utc_isoformat(task.delivered_at),
        }


proactive_care_service = ProactiveCareService()
