"""Outbound notification delivery with privacy-safe audit records."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import httpx

from backend.database import DatabaseManager, NotificationDelivery, User
from backend.services.notification_delivery_service import notification_delivery_service
from backend.utils.datetime_utils import utc_isoformat
from backend.utils.pagination import decode_cursor, encode_cursor, page_payload
from config import Config


ALLOWED_CHANNELS = {"in_app", "email", "sms", "webhook"}

# 通知服务只记录脱敏目标，不保存完整邮箱、手机号或正文。
# 危机 Webhook 只发送事件编号、风险、时间和操作者。
# 每次投递先写 pending，再更新 sent/failed，保证外部失败可审计。


def _mask_target(channel: str, target: str | None) -> str | None:
    value = (target or "").strip()
    if not value:
        return None
    if channel == "email" and "@" in value:
        local, domain = value.split("@", 1)
        return f"{local[:2]}***@{domain}"
    if channel == "sms":
        return f"{'*' * max(0, len(value) - 4)}{value[-4:]}"
    return "configured-webhook"


class NotificationService:
    def _record(
        self,
        *,
        user_id: Optional[str],
        channel: str,
        template_key: str,
        target_masked: Optional[str],
        related_type: str,
        related_id: str,
    ) -> str:
        notification_id = f"notification_{uuid.uuid4().hex}"
        with DatabaseManager() as db:
            db.db.add(
                NotificationDelivery(
                    notification_id=notification_id,
                    user_id=user_id,
                    channel=channel,
                    template_key=template_key,
                    target_masked=target_masked,
                    related_type=related_type,
                    related_id=related_id,
                    status="pending",
                )
            )
            db.db.commit()
        return notification_id

    def _finish(
        self,
        notification_id: str,
        *,
        success: bool,
        error: str = "",
    ) -> None:
        with DatabaseManager() as db:
            record = (
                db.db.query(NotificationDelivery)
                .filter(NotificationDelivery.notification_id == notification_id)
                .first()
            )
            if not record:
                return
            record.status = "sent" if success else "failed"
            record.error_message = None if success else error[:500]
            record.delivered_at = datetime.utcnow() if success else None
            db.db.commit()

    def _user_target(self, user_id: str, channel: str) -> tuple[str | None, str | None]:
        with DatabaseManager() as db:
            user = db.db.query(User).filter(User.user_id == user_id).first()
        if not user:
            return None, "用户不存在"
        if channel == "email":
            if not user.email or not user.email_verified:
                return None, "用户没有已验证邮箱"
            return user.email, None
        if channel == "sms":
            if not user.phone or not user.phone_verified:
                return None, "用户没有已验证手机号"
            return user.phone, None
        return None, "该渠道不直接发送给用户"

    def deliver_care_task(
        self,
        *,
        user_id: str,
        task_id: str,
        message: str,
        channel: str,
    ) -> Dict[str, Any]:
        normalized = channel if channel in ALLOWED_CHANNELS else "in_app"
        if normalized == "in_app":
            notification_id = self._record(
                user_id=user_id,
                channel=normalized,
                template_key="proactive_care_follow_up",
                target_masked=None,
                related_type="care_task",
                related_id=task_id,
            )
            self._finish(notification_id, success=True)
            return {
                "notification_id": notification_id,
                "channel": normalized,
                "status": "sent",
            }

        target, error = self._user_target(user_id, normalized)
        notification_id = self._record(
            user_id=user_id,
            channel=normalized,
            template_key="proactive_care_follow_up",
            target_masked=_mask_target(normalized, target),
            related_type="care_task",
            related_id=task_id,
        )
        if error:
            self._finish(notification_id, success=False, error=error)
            return {
                "notification_id": notification_id,
                "channel": normalized,
                "status": "failed",
                "error": error,
            }

        if normalized == "email":
            success = notification_delivery_service.send_email(
                target,
                "心屿关怀提醒",
                message or "想轻轻问候一下你最近的状态。",
            )
        elif normalized == "sms":
            success = notification_delivery_service.send_sms(
                target,
                message or "心屿关怀提醒：想轻轻问候一下你最近的状态。",
            )
        else:
            success = False
            error = "不支持的关怀通知渠道"

        self._finish(
            notification_id,
            success=success,
            error="" if success else (error or "通知服务未配置或投递失败"),
        )
        return {
            "notification_id": notification_id,
            "channel": normalized,
            "status": "sent" if success else "failed",
        }

    def deliver_crisis_handoff(
        self,
        *,
        event,
        channel: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        if channel not in {"webhook", "email", "sms"}:
            raise ValueError("危机转接渠道必须是 webhook、email 或 sms")

        target = None
        error = None
        if channel in {"email", "sms"}:
            target, error = self._user_target(event.user_id, channel)
        notification_id = self._record(
            user_id=event.user_id,
            channel=channel,
            template_key="crisis_handoff",
            target_masked=_mask_target(channel, target),
            related_type="crisis_event",
            related_id=event.event_id,
        )
        if error:
            self._finish(notification_id, success=False, error=error)
            return {
                "notification_id": notification_id,
                "status": "failed",
                "channel": channel,
                "error": error,
            }

        if channel == "webhook":
            if not Config.CRISIS_HANDOFF_WEBHOOK:
                error = "未配置 CRISIS_HANDOFF_WEBHOOK"
                success = False
            else:
                try:
                    response = httpx.post(
                        Config.CRISIS_HANDOFF_WEBHOOK,
                        json={
                            "event_id": event.event_id,
                            "risk_level": event.risk_level,
                            "status": "handoff_requested",
                            "requested_at": utc_isoformat(event.created_at),
                            "handled_by": actor_id,
                        },
                        timeout=10,
                    )
                    response.raise_for_status()
                    success = True
                except Exception as exc:
                    error = f"危机值班 Webhook 投递失败: {type(exc).__name__}"
                    success = False
        elif channel == "email":
            success = notification_delivery_service.send_email(
                target,
                "心屿人工支持跟进",
                "管理员已收到你的人工支持请求，会按流程跟进。"
                "如果你正面临立即危险，请先拨打 120 或 110。",
            )
            error = None if success else "邮件通知服务未配置或投递失败"
        else:
            success = notification_delivery_service.send_sms(
                target,
                "心屿人工支持已受理。如正面临立即危险，请先拨打 120 或 110。",
            )
            error = None if success else "短信通知服务未配置或投递失败"

        self._finish(
            notification_id,
            success=success,
            error="" if success else (error or "通知投递失败"),
        )
        return {
            "notification_id": notification_id,
            "status": "sent" if success else "failed",
            "channel": channel,
            **({"error": error} if error else {}),
        }

    def deliver_growth_reminder(
        self,
        *,
        user_id: str,
        reminder_id: str,
        channel: str,
    ) -> Dict[str, Any]:
        """Deliver a growth reminder without persisting its private title/body."""
        normalized = channel if channel in ALLOWED_CHANNELS else "in_app"
        notification_id = self._record(
            user_id=user_id,
            channel=normalized,
            template_key="growth_reminder",
            target_masked=None,
            related_type="growth_reminder",
            related_id=reminder_id,
        )
        if normalized == "in_app":
            self._finish(notification_id, success=True)
            return {
                "notification_id": notification_id,
                "channel": normalized,
                "status": "sent",
            }

        target, error = self._user_target(user_id, normalized)
        if error:
            self._finish(notification_id, success=False, error=error)
            return {
                "notification_id": notification_id,
                "channel": normalized,
                "status": "failed",
                "error": error,
            }
        with DatabaseManager() as db:
            record = (
                db.db.query(NotificationDelivery)
                .filter(
                    NotificationDelivery.notification_id == notification_id
                )
                .first()
            )
            if record:
                record.target_masked = _mask_target(normalized, target)
                db.db.commit()
        if normalized == "email":
            success = notification_delivery_service.send_email(
                target,
                "心屿成长计划提醒",
                "你设置的成长计划提醒到了。现在可以记录一次进度，完成多少都可以。",
            )
            error = None if success else "邮件通知服务未配置或投递失败"
        elif normalized == "sms":
            success = notification_delivery_service.send_sms(
                target,
                "心屿成长提醒：现在可以记录一次计划进度，完成多少都可以。",
            )
            error = None if success else "短信通知服务未配置或投递失败"
        else:
            success = False
            error = "成长提醒暂不支持该通知渠道"
        self._finish(
            notification_id,
            success=success,
            error="" if success else (error or "提醒投递失败"),
        )
        return {
            "notification_id": notification_id,
            "channel": normalized,
            "status": "sent" if success else "failed",
            **({"error": error} if error else {}),
        }

    def growth_reminder_stats(
        self,
        user_id: str,
        *,
        days: int = 30,
    ) -> Dict[str, Any]:
        """Aggregate delivery success for the current user only."""
        since = datetime.utcnow() - timedelta(days=max(1, min(days, 365)))
        with DatabaseManager() as db:
            rows = (
                db.db.query(NotificationDelivery)
                .filter(
                    NotificationDelivery.user_id == user_id,
                    NotificationDelivery.template_key == "growth_reminder",
                    NotificationDelivery.related_type == "growth_reminder",
                    NotificationDelivery.created_at >= since,
                )
                .order_by(NotificationDelivery.created_at.desc())
                .all()
            )
            serialized = [
                {
                    "channel": row.channel,
                    "status": row.status,
                    "created_at": utc_isoformat(row.created_at),
                    "delivered_at": utc_isoformat(row.delivered_at),
                }
                for row in rows
            ]
        total = len(serialized)
        sent = sum(1 for item in serialized if item["status"] == "sent")
        failed = sum(1 for item in serialized if item["status"] == "failed")
        by_channel: Dict[str, Dict[str, Any]] = {}
        for item in serialized:
            bucket = by_channel.setdefault(
                item["channel"],
                {"total": 0, "sent": 0, "failed": 0},
            )
            bucket["total"] += 1
            if item["status"] in {"sent", "failed"}:
                bucket[item["status"]] += 1
        return {
            "window_days": days,
            "total": total,
            "sent": sent,
            "failed": failed,
            "pending": total - sent - failed,
            "success_rate": round(sent / max(1, sent + failed), 4),
            "by_channel": by_channel,
            "recent": serialized[:20],
        }

    def list_deliveries(self, limit: int = 200) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(NotificationDelivery)
                .order_by(NotificationDelivery.created_at.desc())
                .limit(max(1, min(limit, 500)))
                .all()
            )
            return [
                {
                    "notification_id": row.notification_id,
                    "user_id": row.user_id,
                    "channel": row.channel,
                    "template_key": row.template_key,
                    "target_masked": row.target_masked,
                    "related_type": row.related_type,
                    "related_id": row.related_id,
                    "status": row.status,
                    "error_message": row.error_message,
                    "created_at": utc_isoformat(row.created_at),
                    "delivered_at": utc_isoformat(row.delivered_at),
                }
                for row in rows
            ]

    def paginate_deliveries(
        self,
        *,
        status: Optional[str] = None,
        channel: Optional[str] = None,
        cursor: Optional[str] = None,
        page_size: int = 20,
    ) -> Dict[str, Any]:
        size = max(1, min(int(page_size), 100))
        cursor_id = decode_cursor(cursor)
        with DatabaseManager() as db:
            query = db.db.query(NotificationDelivery)
            if status:
                query = query.filter(NotificationDelivery.status == status)
            if channel:
                query = query.filter(NotificationDelivery.channel == channel)
            total = query.count()
            if cursor_id is not None:
                query = query.filter(NotificationDelivery.id < cursor_id)
            rows = (
                query.order_by(NotificationDelivery.id.desc())
                .limit(size + 1)
                .all()
            )
        has_more = len(rows) > size
        page_rows = rows[:size]
        next_cursor = encode_cursor(page_rows[-1].id) if has_more and page_rows else None
        serialized = [
            {
                "notification_id": row.notification_id,
                "user_id": row.user_id,
                "channel": row.channel,
                "template_key": row.template_key,
                "target_masked": row.target_masked,
                "related_type": row.related_type,
                "related_id": row.related_id,
                "status": row.status,
                "error_message": row.error_message,
                "created_at": utc_isoformat(row.created_at),
                "delivered_at": utc_isoformat(row.delivered_at),
            }
            for row in page_rows
        ]
        return page_payload(
            serialized,
            total=total,
            page_size=size,
            next_cursor=next_cursor,
            items_key="deliveries",
        )


notification_service = NotificationService()
