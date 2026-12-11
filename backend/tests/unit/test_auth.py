"""Authentication helper tests."""

import uuid

import pytest
import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.responses import Response

from backend.auth.security import (
    create_app_lock_token,
    create_access_token,
    decode_app_lock_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from backend.auth.router import _set_refresh_cookie
from backend.auth.router import router as auth_router
from backend.auth.sso import create_state
from backend.auth.service import create_user, get_or_create_wechat_user
from backend.database import DatabaseManager, RefreshToken, User, create_tables


def test_password_hash_round_trip():
    encoded = hash_password("Strong-Test-Password-123!")

    assert encoded.startswith("scrypt$")
    assert verify_password("Strong-Test-Password-123!", encoded) is True
    assert verify_password("wrong-password", encoded) is False


def test_jwt_round_trip():
    token = create_access_token(
        user_id="admin",
        username="admin",
        role="admin",
    )

    payload = decode_access_token(token)

    assert payload["sub"] == "admin"
    assert payload["username"] == "admin"
    assert payload["role"] == "admin"
    assert payload["type"] == "access"
    assert payload["ver"] == 1


def test_tampered_jwt_is_rejected():
    token = create_access_token(
        user_id="admin",
        username="admin",
        role="admin",
    )
    tampered = f"{token[:-1]}x"

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(tampered)


def test_refresh_cookie_is_http_only(monkeypatch):
    from config import Config

    monkeypatch.setattr(Config, "AUTH_COOKIE_SECURE", True)
    response = Response()

    _set_refresh_cookie(response, "opaque-token")

    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "Secure" in cookie
    assert "SameSite=lax" in cookie
    assert "Path=/auth" in cookie


def test_sso_state_rejects_protocol_relative_redirect():
    from backend.auth.sso import decode_state

    state = decode_state(create_state("//attacker.example/path"))

    assert state["return_to"] == "/dashboard"


def test_app_lock_token_is_scoped_to_user_and_type():
    token = create_app_lock_token(user_id="alice")
    payload = decode_app_lock_token(token)

    assert payload["sub"] == "alice"
    assert payload["type"] == "app_lock"


def test_wechat_openid_maps_to_one_personal_account():
    create_tables()
    openid = f"openid_{uuid.uuid4().hex}"
    with DatabaseManager() as db:
        try:
            first = get_or_create_wechat_user(db.db, openid)
            second = get_or_create_wechat_user(db.db, openid)
            assert first.user_id == second.user_id
            assert first.sso_provider == "wechat_mini"
            assert first.sso_subject == openid
        finally:
            user = (
                db.db.query(User)
                .filter(User.sso_subject == openid)
                .first()
            )
            if user:
                db.db.delete(user)
                db.db.commit()


def test_login_returns_access_token_and_http_only_refresh_cookie():
    create_tables()
    username = "cookie_user"
    with DatabaseManager() as db:
        existing = (
            db.db.query(User)
            .filter(User.username == username)
            .first()
        )
        if existing:
            db.db.delete(existing)
            db.db.commit()
        create_user(
            db.db,
            username=username,
            password="Cookie-Test-Password-123!",
        )

    app = FastAPI()
    app.include_router(auth_router)
    client = TestClient(app)
    response = client.post(
        "/auth/login",
        json={
            "username": username,
            "password": "Cookie-Test-Password-123!",
        },
    )

    assert response.status_code == 200
    assert response.json()["access_token"]
    assert "refresh_token" not in response.json()
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "Path=/auth" in cookie


def test_mini_login_returns_rotating_refresh_token():
    create_tables()
    username = f"mini_user_{uuid.uuid4().hex[:10]}"
    with DatabaseManager() as db:
        user = create_user(
            db.db,
            username=username,
            password="Mini-Test-Password-123!",
        )
        user_id = user.user_id

    app = FastAPI()
    app.include_router(auth_router)
    client = TestClient(app)
    login_response = client.post(
        "/auth/login",
        json={
            "username": username,
            "password": "Mini-Test-Password-123!",
            "client_type": "mini",
        },
    )

    assert login_response.status_code == 200
    login_body = login_response.json()
    assert login_body["access_token"]
    assert login_body["access_token_expires_at"]
    assert login_body["refresh_token"]

    refresh_response = client.post(
        "/auth/refresh",
        json={
            "refresh_token": login_body["refresh_token"],
            "client_type": "mini",
        },
    )
    assert refresh_response.status_code == 200
    refresh_body = refresh_response.json()
    assert refresh_body["access_token"]
    assert refresh_body["refresh_token"]
    assert refresh_body["refresh_token"] != login_body["refresh_token"]

    with DatabaseManager() as db:
        db.db.query(RefreshToken).filter(
            RefreshToken.user_id == user_id
        ).delete(synchronize_session=False)
        db.db.query(User).filter(User.user_id == user_id).delete(
            synchronize_session=False
        )
        db.db.commit()
