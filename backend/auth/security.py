"""Password hashing and JWT token helpers."""

import base64
import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt

from config import Config


_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32


def _b64encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _b64decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def hash_password(password: str) -> str:
    """Hash a password with salted scrypt."""
    salt = os.urandom(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    return (
        f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}$"
        f"{_b64encode(salt)}${_b64encode(digest)}"
    )


def verify_password(password: str, encoded: str | None) -> bool:
    """Verify a password without exposing hashing internals."""
    if not encoded:
        return False
    try:
        algorithm, n, r, p, salt, expected = encoded.split("$", 5)
        if algorithm != "scrypt":
            return False
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=_b64decode(salt),
            n=int(n),
            r=int(r),
            p=int(p),
            dklen=len(_b64decode(expected)),
        )
        return hmac.compare_digest(actual, _b64decode(expected))
    except (ValueError, TypeError):
        return False


def _jwt_secret() -> str:
    secret = (Config.JWT_SECRET_KEY or "").strip()
    if not secret:
        raise RuntimeError("JWT_SECRET_KEY 未配置")
    return secret


def create_access_token(
    *,
    user_id: str,
    username: str,
    role: str,
    auth_epoch: int = 1,
) -> str:
    """Create a short-lived signed access token."""
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=Config.JWT_ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": user_id,
        "username": username,
        "role": role,
        "type": "access",
        "ver": auth_epoch,
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "iss": Config.JWT_ISSUER,
        "aud": Config.JWT_AUDIENCE,
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=Config.JWT_ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Validate JWT signature, expiry, issuer, and audience."""
    return jwt.decode(
        token,
        _jwt_secret(),
        algorithms=[Config.JWT_ALGORITHM],
        issuer=Config.JWT_ISSUER,
        audience=Config.JWT_AUDIENCE,
    )


def create_app_lock_token(
    *,
    user_id: str,
    expires_minutes: Optional[int] = None,
) -> str:
    now = datetime.now(timezone.utc)
    effective_minutes = expires_minutes or Config.APP_LOCK_UNLOCK_MINUTES
    payload = {
        "sub": user_id,
        "type": "app_lock",
        "iat": int(now.timestamp()),
        "exp": int(
            (
                now
                + timedelta(minutes=max(1, int(effective_minutes)))
            ).timestamp()
        ),
        "iss": Config.JWT_ISSUER,
        "aud": Config.JWT_AUDIENCE,
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=Config.JWT_ALGORITHM)


def decode_app_lock_token(token: str) -> Dict[str, Any]:
    payload = jwt.decode(
        token,
        _jwt_secret(),
        algorithms=[Config.JWT_ALGORITHM],
        issuer=Config.JWT_ISSUER,
        audience=Config.JWT_AUDIENCE,
    )
    if payload.get("type") != "app_lock":
        raise jwt.InvalidTokenError("wrong token type")
    return payload
