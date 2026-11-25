"""Optional application-level encryption for selected sensitive fields."""

from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from config import Config


PREFIX = "enc:v1:"


def _fernet():
    secret = (Config.DATA_ENCRYPTION_KEY or "").strip()
    if not secret:
        return None
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
    return Fernet(key)


def encrypt_sensitive_field(value: str | None) -> str | None:
    if value is None:
        return None
    fernet = _fernet()
    if not fernet:
        return value
    token = fernet.encrypt(str(value).encode("utf-8")).decode("ascii")
    return f"{PREFIX}{token}"


def decrypt_sensitive_field(value: str | None) -> str | None:
    if value is None or not str(value).startswith(PREFIX):
        return value
    fernet = _fernet()
    if not fernet:
        return "[ENCRYPTED]"
    try:
        token = str(value)[len(PREFIX):]
        return fernet.decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return "[DECRYPTION_FAILED]"
