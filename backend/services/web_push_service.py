"""Browser Web Push subscription storage and privacy-safe delivery."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict

from config import Config, PROJECT_ROOT
from backend.database import (
    DatabaseManager,
    NotificationDelivery,
    PushSubscription,
)
from backend.utils.datetime_utils import utc_isoformat


class WebPushService:
    @staticmethod
    def public_config() -> Dict[str, Any]:
        try:
            import pywebpush  # noqa: F401

            package_ready = True
        except ModuleNotFoundError:
            package_ready = False
        configured = bool(
            package_ready
            and Config.WEB_PUSH_VAPID_PUBLIC_KEY
            and Config.WEB_PUSH_VAPID_PRIVATE_KEY
        )
        return {
            "enabled": configured,
            "package_ready": package_ready,
            "public_key": Config.WEB_PUSH_VAPID_PUBLIC_KEY if configured else "",
            "subject_configured": bool(Config.WEB_PUSH_SUBJECT),
        }

    def register_subscription(
        self,
        user_id: str,
        *,
        endpoint: str,
        p256dh: str,
        auth: str,
        user_agent: str = "",
    ) -> Dict[str, Any]:
        endpoint = endpoint.strip()
        p256dh = p256dh.strip()
        auth = auth.strip()
        if not endpoint or len(endpoint) > 8000:
            raise ValueError("无效的推送订阅地址")
        if not p256dh or not auth:
            raise ValueError("推送订阅密钥不完整")
        endpoint_hash = hashlib.sha256(endpoint.encode("utf-8")).hexdigest()
        with DatabaseManager() as db:
            row = (
                db.db.query(PushSubscription)
                .filter(PushSubscription.endpoint_hash == endpoint_hash)
                .first()
            )
            if row and row.user_id != user_id:
                raise PermissionError("该推送订阅属于其他用户")
            if not row:
                row = PushSubscription(
                    subscription_id=f"push_{uuid.uuid4().hex}",
                    user_id=user_id,
                    endpoint=endpoint,
                    endpoint_hash=endpoint_hash,
                    p256dh=p256dh,
                    auth=auth,
                )
                db.db.add(row)
            row.user_agent = user_agent[:500]
            row.enabled = True
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return {
                "subscription_id": row.subscription_id,
                "enabled": bool(row.enabled),
                "created_at": utc_isoformat(row.created_at),
            }

    def remove_subscription(
        self,
        user_id: str,
        subscription_id: str,
    ) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(PushSubscription)
                .filter(
                    PushSubscription.user_id == user_id,
                    PushSubscription.subscription_id == subscription_id,
                )
                .first()
            )
            if not row:
                return False
            db.db.delete(row)
            db.db.commit()
            return True

    def send_to_user(
        self,
        user_id: str,
        *,
        title: str,
        body: str,
        data: Dict[str, Any] | None = None,
    ) -> Dict[str, Any]:
        config = self.public_config()
        if not config["enabled"]:
            return {
                "configured": False,
                "delivered": 0,
                "failed": 0,
            }

        from pywebpush import WebPushException, webpush

        private_key = Config.WEB_PUSH_VAPID_PRIVATE_KEY
        if private_key.endswith(".pem"):
            key_path = Path(private_key)
            if not key_path.is_absolute():
                private_key = str(Path(PROJECT_ROOT) / key_path)

        with DatabaseManager() as db:
            subscriptions = (
                db.db.query(PushSubscription)
                .filter(
                    PushSubscription.user_id == user_id,
                    PushSubscription.enabled == True,
                )
                .all()
            )

        delivered = 0
        failed = 0
        expired_ids = []
        for row in subscriptions:
            notification_id = f"notification_{uuid.uuid4().hex}"
            audit = None
            with DatabaseManager() as db:
                audit = NotificationDelivery(
                    notification_id=notification_id,
                    user_id=user_id,
                    channel="web_push",
                    template_key="personal_care",
                    target_masked=f"push:{row.subscription_id[-8:]}",
                    related_type="push_subscription",
                    related_id=row.subscription_id,
                    status="pending",
                )
                db.db.add(audit)
                db.db.commit()
            try:
                webpush(
                    subscription_info={
                        "endpoint": row.endpoint,
                        "keys": {"p256dh": row.p256dh, "auth": row.auth},
                    },
                    data=json.dumps(
                        {
                            "title": title[:120],
                            "body": body[:500],
                            "data": data or {},
                        },
                        ensure_ascii=False,
                    ),
                    vapid_private_key=private_key,
                    vapid_claims={"sub": Config.WEB_PUSH_SUBJECT},
                    timeout=10,
                )
                delivered += 1
                self._finish_audit(notification_id, success=True)
            except WebPushException as exc:
                failed += 1
                status_code = getattr(exc.response, "status_code", None)
                if status_code in {404, 410}:
                    expired_ids.append(row.subscription_id)
                self._finish_audit(
                    notification_id,
                    success=False,
                    error=f"web_push_status_{status_code or 'unknown'}",
                )
            except Exception as exc:
                failed += 1
                self._finish_audit(
                    notification_id,
                    success=False,
                    error=type(exc).__name__,
                )

        if expired_ids:
            with DatabaseManager() as db:
                db.db.query(PushSubscription).filter(
                    PushSubscription.user_id == user_id,
                    PushSubscription.subscription_id.in_(expired_ids),
                ).delete(synchronize_session=False)
                db.db.commit()
        return {
            "configured": True,
            "delivered": delivered,
            "failed": failed,
        }

    @staticmethod
    def _finish_audit(
        notification_id: str,
        *,
        success: bool,
        error: str = "",
    ) -> None:
        with DatabaseManager() as db:
            row = (
                db.db.query(NotificationDelivery)
                .filter(NotificationDelivery.notification_id == notification_id)
                .first()
            )
            if not row:
                return
            row.status = "delivered" if success else "failed"
            row.delivered_at = datetime.utcnow() if success else None
            row.error_message = error[:1000]
            db.db.commit()


web_push_service = WebPushService()
