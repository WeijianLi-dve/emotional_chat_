"""Optional SMTP and SMS-webhook delivery for account verification."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

import httpx

from config import Config


class NotificationDeliveryService:
    """Thin SMTP/SMS adapter; returning False means provider is absent or failed."""

    def send_email(self, target: str, subject: str, body: str) -> bool:
        """Send a plain-text email through the configured SMTP provider."""
        if not Config.SMTP_HOST or not Config.SMTP_FROM:
            return False
        message = EmailMessage()
        message["From"] = Config.SMTP_FROM
        message["To"] = target
        message["Subject"] = subject
        message.set_content(body)
        try:
            with smtplib.SMTP(Config.SMTP_HOST, Config.SMTP_PORT, timeout=10) as smtp:
                if Config.SMTP_USE_TLS:
                    smtp.starttls()
                if Config.SMTP_USERNAME:
                    smtp.login(Config.SMTP_USERNAME, Config.SMTP_PASSWORD)
                smtp.send_message(message)
            return True
        except Exception:
            return False

    def send_sms(self, target: str, body: str) -> bool:
        """Send SMS through the configured generic SMS webhook."""
        if not Config.SMS_DELIVERY_WEBHOOK:
            return False
        try:
            response = httpx.post(
                Config.SMS_DELIVERY_WEBHOOK,
                json={"to": target, "message": body},
                timeout=10,
            )
            response.raise_for_status()
            return True
        except Exception:
            return False


notification_delivery_service = NotificationDeliveryService()
