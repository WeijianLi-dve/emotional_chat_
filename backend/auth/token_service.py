"""Opaque refresh, password-reset, and verification-token lifecycle."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, Optional, Tuple

from backend.database import (
    AdminPasswordResetSecret,
    DatabaseManager,
    PasswordResetToken,
    RefreshToken,
    User,
    UserVerificationCode,
)
from config import Config


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_refresh_token(user_id: str) -> Tuple[str, datetime]:
    token = secrets.token_urlsafe(48)
    jti = uuid.uuid4().hex
    expires_at = datetime.utcnow() + timedelta(
        days=Config.JWT_REFRESH_TOKEN_EXPIRE_DAYS
    )
    with DatabaseManager() as db:
        db.db.add(
            RefreshToken(
                jti=jti,
                token_hash=_hash_token(token),
                user_id=user_id,
                expires_at=expires_at,
            )
        )
        db.db.commit()
    return token, expires_at


def rotate_refresh_token(token: str) -> Optional[Tuple[Dict[str, Any], str, datetime]]:
    token_hash = _hash_token(token)
    now = datetime.utcnow()
    with DatabaseManager() as db:
        record = (
            db.db.query(RefreshToken)
            .filter(
                RefreshToken.token_hash == token_hash,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > now,
            )
            .with_for_update()
            .first()
        )
        if not record:
            return None
        user = (
            db.db.query(User)
            .filter(User.user_id == record.user_id, User.is_active == True)
            .first()
        )
        if not user:
            return None
        new_token = secrets.token_urlsafe(48)
        new_jti = uuid.uuid4().hex
        expires_at = now + timedelta(days=Config.JWT_REFRESH_TOKEN_EXPIRE_DAYS)
        record.revoked_at = now
        record.replaced_by = new_jti
        db.db.add(
            RefreshToken(
                jti=new_jti,
                token_hash=_hash_token(new_token),
                user_id=user.user_id,
                expires_at=expires_at,
            )
        )
        db.db.commit()
        return (
            {
                "user_id": user.user_id,
                "username": user.username,
                "role": user.role or "user",
                "is_active": bool(user.is_active),
                "email": user.email,
                "phone": user.phone,
                "email_verified": bool(user.email_verified),
                "phone_verified": bool(user.phone_verified),
                "auth_epoch": int(user.auth_epoch or 1),
            },
            new_token,
            expires_at,
        )


def revoke_all_refresh_tokens(user_id: str) -> int:
    with DatabaseManager() as db:
        count = (
            db.db.query(RefreshToken)
            .filter(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .update({"revoked_at": datetime.utcnow()}, synchronize_session=False)
        )
        db.db.commit()
        return count


def create_password_reset_token(user_id: str) -> Tuple[str, datetime]:
    token = secrets.token_urlsafe(40)
    expires_at = datetime.utcnow() + timedelta(minutes=30)
    with DatabaseManager() as db:
        db.db.add(
            PasswordResetToken(
                reset_id=uuid.uuid4().hex,
                user_id=user_id,
                token_hash=_hash_token(token),
                expires_at=expires_at,
            )
        )
        db.db.commit()
    return token, expires_at


def consume_password_reset_token(token: str, new_password_hash: str) -> bool:
    now = datetime.utcnow()
    with DatabaseManager() as db:
        record = (
            db.db.query(PasswordResetToken)
            .filter(
                PasswordResetToken.token_hash == _hash_token(token),
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .with_for_update()
            .first()
        )
        if not record:
            return False
        user = (
            db.db.query(User)
            .filter(User.user_id == record.user_id, User.is_active == True)
            .first()
        )
        if not user:
            return False
        user.password_hash = new_password_hash
        user.auth_epoch = int(user.auth_epoch or 1) + 1
        record.used_at = now
        db.db.query(RefreshToken).filter(
            RefreshToken.user_id == user.user_id,
            RefreshToken.revoked_at.is_(None),
        ).update(
            {"revoked_at": now},
            synchronize_session=False,
        )
        db.db.query(AdminPasswordResetSecret).filter(
            AdminPasswordResetSecret.user_id == user.user_id
        ).delete(synchronize_session=False)
        db.db.commit()
        return True


def create_verification_code(user_id: str, channel: str, target: str):
    code = f"{secrets.randbelow(1000000):06d}"
    expires_at = datetime.utcnow() + timedelta(minutes=10)
    with DatabaseManager() as db:
        db.db.add(
            UserVerificationCode(
                user_id=user_id,
                channel=channel,
                target=target,
                code_hash=_hash_token(code),
                expires_at=expires_at,
            )
        )
        db.db.commit()
    return code, expires_at


def consume_verification_code(user_id: str, channel: str, code: str) -> bool:
    now = datetime.utcnow()
    with DatabaseManager() as db:
        record = (
            db.db.query(UserVerificationCode)
            .filter(
                UserVerificationCode.user_id == user_id,
                UserVerificationCode.channel == channel,
                UserVerificationCode.code_hash == _hash_token(code),
                UserVerificationCode.used_at.is_(None),
                UserVerificationCode.expires_at > now,
            )
            .order_by(UserVerificationCode.created_at.desc())
            .with_for_update()
            .first()
        )
        if not record:
            return False
        record.used_at = now
        user = db.db.query(User).filter(User.user_id == user_id).first()
        if channel == "email":
            user.email = record.target
            user.email_verified = True
        elif channel == "phone":
            user.phone = record.target
            user.phone_verified = True
        db.db.commit()
        return True
