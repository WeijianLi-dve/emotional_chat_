"""Secure generation and encrypted recovery of administrator-reset passwords."""

from __future__ import annotations

import base64
import hashlib
import secrets
import string

from cryptography.fernet import Fernet, InvalidToken

from config import Config


PREFIX = "admin-reset-v1:"
PASSWORD_LENGTH = 20
SYMBOLS = "!@#$%&*+-_=?"


def _encryption_key() -> str:
    key_material = (
        getattr(Config, "ADMIN_RESET_ENCRYPTION_KEY", "")
        or getattr(Config, "DATA_ENCRYPTION_KEY", "")
        or getattr(Config, "JWT_SECRET_KEY", "")
    ).strip()
    if not key_material:
        raise RuntimeError("缺少管理员密码重置加密密钥")
    derived = hashlib.sha256(
        f"xinyu-admin-reset-password:{key_material}".encode("utf-8")
    ).digest()
    return base64.urlsafe_b64encode(derived).decode("ascii")


def generate_temporary_password(length: int = PASSWORD_LENGTH) -> str:
    length = max(16, min(int(length), 48))
    alphabet = string.ascii_letters + string.digits + SYMBOLS
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(length))
        if (
            any(char.islower() for char in password)
            and any(char.isupper() for char in password)
            and any(char.isdigit() for char in password)
            and any(char in SYMBOLS for char in password)
        ):
            return password


def encrypt_temporary_password(password: str) -> str:
    token = Fernet(_encryption_key()).encrypt(password.encode("utf-8")).decode(
        "ascii"
    )
    return f"{PREFIX}{token}"


def decrypt_temporary_password(value: str) -> str:
    if not value.startswith(PREFIX):
        raise InvalidToken("invalid reset secret format")
    token = value[len(PREFIX):]
    return Fernet(_encryption_key()).decrypt(token.encode("ascii")).decode(
        "utf-8"
    )
