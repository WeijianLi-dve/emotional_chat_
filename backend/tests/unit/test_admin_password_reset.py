"""Administrator password reset secrets stay encrypted and lifecycle-bound."""

from uuid import uuid4

import pytest
from fastapi import Response
from starlette.requests import Request

from backend.auth.admin_password_reset_service import (
    decrypt_temporary_password,
    encrypt_temporary_password,
    generate_temporary_password,
)
from backend.auth.security import hash_password
from backend.auth.service import authenticate_user
from backend.auth.router import PasswordChangeRequest, change_password
from backend.auth.token_service import (
    consume_password_reset_token,
    create_password_reset_token,
    create_refresh_token,
)
from backend.database import (
    AdminPasswordResetSecret,
    ChatSession,
    DatabaseManager,
    RefreshToken,
    User,
    UserPersonalization,
    create_tables,
)
from config import Config
from backend.routers.admin import (
    reset_user_password,
    view_reset_user_password,
)


def test_temporary_password_meets_policy_and_is_encrypted(monkeypatch):
    monkeypatch.setattr(
        Config,
        "ADMIN_RESET_ENCRYPTION_KEY",
        "test-only-admin-reset-key-with-enough-entropy",
    )
    password = generate_temporary_password()
    encrypted = encrypt_temporary_password(password)

    assert len(password) == 20
    assert any(char.islower() for char in password)
    assert any(char.isupper() for char in password)
    assert any(char.isdigit() for char in password)
    assert any(char in "!@#$%&*+-_=?" for char in password)
    assert password not in encrypted
    assert decrypt_temporary_password(encrypted) == password


def test_user_password_change_clears_admin_reset_secret(monkeypatch):
    monkeypatch.setattr(
        Config,
        "ADMIN_RESET_ENCRYPTION_KEY",
        "test-only-admin-reset-key-with-enough-entropy",
    )
    create_tables()
    user_id = f"reset-user-{uuid4().hex}"
    password = generate_temporary_password()
    with DatabaseManager() as db:
        db.db.add(
            User(
                user_id=user_id,
                username=user_id,
                password_hash=hash_password(password),
                role="user",
                is_active=True,
            )
        )
        db.db.add(
            AdminPasswordResetSecret(
                user_id=user_id,
                password_encrypted=encrypt_temporary_password(password),
                created_by="super-admin",
            )
        )
        db.db.commit()

    create_refresh_token(user_id)
    token, _ = create_password_reset_token(user_id)
    assert consume_password_reset_token(
        token,
        hash_password("User-Changed-Password-123!"),
    )

    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).one()
        assert int(user.auth_epoch or 1) == 2
        assert (
            db.db.query(RefreshToken)
            .filter(RefreshToken.user_id == user_id)
            .filter(RefreshToken.revoked_at.is_(None))
            .count()
            == 0
        )
        assert (
            db.db.query(AdminPasswordResetSecret)
            .filter(AdminPasswordResetSecret.user_id == user_id)
            .first()
            is None
        )


@pytest.mark.asyncio
async def test_reset_api_hashes_password_and_allows_super_admin_review(
    monkeypatch,
):
    monkeypatch.setattr(
        Config,
        "ADMIN_RESET_ENCRYPTION_KEY",
        "test-only-admin-reset-key-with-enough-entropy",
    )
    create_tables()
    user_id = f"reset-api-user-{uuid4().hex}"
    with DatabaseManager() as db:
        db.db.add(
            User(
                user_id=user_id,
                username=user_id,
                password_hash=hash_password("Original-Password-123!"),
                role="user",
                is_active=True,
            )
        )
        db.db.add(
            ChatSession(
                session_id=f"session-{user_id}",
                user_id=user_id,
                title="保留的历史会话",
            )
        )
        db.db.add(
            UserPersonalization(
                user_id=user_id,
                role_name="保留的配置",
            )
        )
        db.db.commit()
    create_refresh_token(user_id)

    request = Request(
        {
            "type": "http",
            "method": "POST",
            "path": f"/admin/users/{user_id}/reset-password",
            "headers": [],
        }
    )
    request.state.current_user = {
        "user_id": "super-admin-test",
        "username": "superAdmin",
        "role": "super_admin",
    }
    response = Response()
    created = await reset_user_password(user_id, request, response)

    assert response.headers["cache-control"] == "no-store"
    assert created["temporary_password"]
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).one()
        assert authenticate_user(
            db.db,
            user_id,
            created["temporary_password"],
        )
        secret = (
            db.db.query(AdminPasswordResetSecret)
            .filter(AdminPasswordResetSecret.user_id == user_id)
            .one()
        )
        assert created["temporary_password"] not in secret.password_encrypted
        assert int(user.auth_epoch or 1) == 2
        assert (
            db.db.query(RefreshToken)
            .filter(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .count()
            == 0
        )
        assert (
            db.db.query(ChatSession)
            .filter(ChatSession.user_id == user_id)
            .count()
            == 1
        )
        assert (
            db.db.query(UserPersonalization)
            .filter(UserPersonalization.user_id == user_id)
            .count()
            == 1
        )
    reviewed = await view_reset_user_password(
        user_id,
        request,
        Response(),
    )
    assert reviewed["pending"] is True
    assert reviewed["temporary_password"] == created["temporary_password"]


@pytest.mark.asyncio
async def test_user_password_change_preserves_data_and_clears_reset_secret(
    monkeypatch,
):
    monkeypatch.setattr(
        Config,
        "ADMIN_RESET_ENCRYPTION_KEY",
        "test-only-admin-reset-key-with-enough-entropy",
    )
    create_tables()
    user_id = f"change-password-user-{uuid4().hex}"
    old_password = "Original-Password-123!"
    new_password = "Changed-Password-456!"
    with DatabaseManager() as db:
        db.db.add(
            User(
                user_id=user_id,
                username=user_id,
                password_hash=hash_password(old_password),
                role="user",
                is_active=True,
            )
        )
        db.db.add(
            ChatSession(
                session_id=f"session-{user_id}",
                user_id=user_id,
                title="修改密码前的历史",
            )
        )
        db.db.add(
            UserPersonalization(
                user_id=user_id,
                role_name="修改密码前的配置",
            )
        )
        db.db.add(
            AdminPasswordResetSecret(
                user_id=user_id,
                password_encrypted=encrypt_temporary_password(old_password),
                created_by="super-admin",
            )
        )
        db.db.commit()

    create_refresh_token(user_id)
    request = Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/auth/change-password",
            "headers": [],
        }
    )
    request.state.current_user = {
        "user_id": user_id,
        "username": user_id,
        "role": "user",
    }
    result = await change_password(
        PasswordChangeRequest(
            current_password=old_password,
            new_password=new_password,
        ),
        request,
        Response(),
    )

    assert result["history_preserved"] is True
    assert result["sessions_preserved"] is False
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).one()
        assert int(user.auth_epoch or 1) == 2
        assert authenticate_user(db.db, user_id, new_password)
        assert (
            db.db.query(RefreshToken)
            .filter(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .count()
            == 0
        )
        assert (
            db.db.query(ChatSession)
            .filter(ChatSession.user_id == user_id)
            .count()
            == 1
        )
        assert (
            db.db.query(UserPersonalization)
            .filter(UserPersonalization.user_id == user_id)
            .count()
            == 1
        )
        assert (
            db.db.query(AdminPasswordResetSecret)
            .filter(AdminPasswordResetSecret.user_id == user_id)
            .first()
            is None
        )
