"""JWT registration, login, and current-user endpoints."""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic.v1 import BaseModel, Field, validator
from sqlalchemy.orm import Session

from backend.auth.access import get_current_user, require_roles
from backend.auth.security import create_access_token, hash_password, verify_password
from backend.auth.service import (
    authenticate_user,
    create_user,
    get_or_create_wechat_user,
    get_user_by_username,
    resolve_wechat_openid,
    serialize_user,
    validate_password,
    verify_user_mfa,
)
from backend.auth.token_service import (
    consume_password_reset_token,
    consume_verification_code,
    create_password_reset_token,
    create_refresh_token,
    create_verification_code,
    revoke_all_refresh_tokens,
    rotate_refresh_token,
)
from backend.database import AdminPasswordResetSecret, DatabaseManager, User, get_db
from config import Config
from backend.services.notification_delivery_service import notification_delivery_service
from backend.auth.rate_limit_service import auth_rate_limit_service


router = APIRouter(prefix="/auth", tags=["认证"])


class RegisterRequest(BaseModel):
    username: str
    password: str
    client_type: str = Field("web", pattern=r"^(web|mini)$")

    @validator("username")
    def strip_username(cls, value):
        return value.strip()


class LoginRequest(BaseModel):
    username: str
    password: str
    mfa_code: Optional[str] = Field(None, max_length=32)
    client_type: str = Field("web", pattern=r"^(web|mini)$")


class WechatLoginRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=512)
    client_type: str = Field("mini", pattern=r"^(web|mini)$")


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None
    client_type: str = Field("web", pattern=r"^(web|mini)$")


class PasswordResetRequestModel(BaseModel):
    account: str


class PasswordResetConfirmRequest(BaseModel):
    token: str
    new_password: str


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


class ContactUpdateRequest(BaseModel):
    email: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=30)


class VerificationRequestModel(BaseModel):
    channel: str
    target: str


class VerificationConfirmModel(BaseModel):
    channel: str
    code: str


class AdminUserUpdateRequest(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[str] = None
    disabled_reason: Optional[str] = Field(None, max_length=255)


# 认证流程：
# 1. authenticate_user 只校验用户名、密码和账号状态。
# 2. _require_mfa 在密码正确后执行 TOTP/恢复码第二步。
# 3. _token_response 同时签发 Access Token 和 Refresh Token。
# 4. auth_epoch 用于停用账号、改角色和退出登录后批量失效旧 token。
# 5. 登录失败按 IP + 用户名限流，避免暴力破解。


REFRESH_COOKIE_NAME = "xinyu_refresh_token"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=max(1, int(Config.JWT_REFRESH_TOKEN_EXPIRE_DAYS)) * 86400,
        httponly=True,
        secure=bool(Config.AUTH_COOKIE_SECURE),
        samesite="lax",
        path="/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/auth",
        secure=bool(Config.AUTH_COOKIE_SECURE),
        httponly=True,
        samesite="lax",
    )


def _token_response(
    user,
    response: Response,
    *,
    client_type: str = "web",
) -> dict:
    refresh_token, refresh_expires = create_refresh_token(user.user_id)
    if client_type == "mini":
        # Mini programs do not consistently persist HttpOnly cookies. Only this
        # client receives the rotating opaque refresh token in the JSON body.
        result = {"refresh_token": refresh_token}
    else:
        _set_refresh_cookie(response, refresh_token)
        result = {}
    result.update({
        "access_token": create_access_token(
            user_id=user.user_id,
            username=user.username,
            role=user.role or "user",
            auth_epoch=int(user.auth_epoch or 1),
        ),
        "access_token_expires_at": (
            datetime.now(timezone.utc)
            + timedelta(minutes=Config.JWT_ACCESS_TOKEN_EXPIRE_MINUTES)
        ).isoformat(),
        "refresh_expires_at": refresh_expires.isoformat(),
        "token_type": "bearer",
        "user": serialize_user(user),
    })
    return result


def _require_mfa(db: Session, user, payload: LoginRequest, rate_key: str) -> None:
    if not user.mfa_enabled:
        return
    if not payload.mfa_code:
        raise HTTPException(status_code=428, detail="MFA_REQUIRED")
    if not verify_user_mfa(db, user, payload.mfa_code):
        auth_rate_limit_service.record_failure(rate_key)
        raise HTTPException(status_code=401, detail="MFA_INVALID")


@router.post("/register")
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    rate_key = f"register:{request.client.host if request.client else 'unknown'}"
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="注册尝试过多，请稍后重试")
    auth_rate_limit_service.record_failure(rate_key)
    try:
        user = create_user(
            db,
            username=payload.username,
            password=payload.password,
            role="user",
        )
        return _token_response(
            user,
            response,
            client_type=payload.client_type,
        )
    except ValueError as exc:
        if "已存在" in str(exc):
            raise HTTPException(status_code=409, detail=str(exc))
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/login")
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    rate_key = f"{(request.client.host if request.client else 'unknown')}:{payload.username.lower()}"
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="登录尝试过多，请稍后重试")
    user = authenticate_user(db, payload.username, payload.password)
    if not user:
        auth_rate_limit_service.record_failure(rate_key)
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    _require_mfa(db, user, payload, rate_key)
    auth_rate_limit_service.clear(rate_key)
    return _token_response(
        user,
        response,
        client_type=payload.client_type,
    )


@router.post("/wechat-login")
async def wechat_login(
    payload: WechatLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if not Config.WECHAT_MINI_APP_ID or not Config.WECHAT_MINI_APP_SECRET:
        raise HTTPException(
            status_code=503,
            detail="微信一键登录尚未配置，请继续使用账号密码登录",
        )
    rate_key = (
        f"wechat-login:"
        f"{request.client.host if request.client else 'unknown'}"
    )
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="登录尝试过多，请稍后重试")
    try:
        openid = await resolve_wechat_openid(payload.code)
    except ValueError as exc:
        auth_rate_limit_service.record_failure(rate_key)
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except Exception as exc:
        auth_rate_limit_service.record_failure(rate_key)
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc
    try:
        user = get_or_create_wechat_user(db, openid)
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    auth_rate_limit_service.clear(rate_key)
    return _token_response(
        user,
        response,
        client_type=payload.client_type,
    )


@router.post("/admin/login")
async def admin_login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Login endpoint reserved for management-console roles."""
    rate_key = f"admin:{(request.client.host if request.client else 'unknown')}:{payload.username.lower()}"
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="登录尝试过多，请稍后重试")
    user = authenticate_user(db, payload.username, payload.password)
    if not user or user.role not in {"admin", "super_admin"}:
        auth_rate_limit_service.record_failure(rate_key)
        raise HTTPException(status_code=401, detail="账号密码错误或该账号无管理端权限")
    _require_mfa(db, user, payload, rate_key)
    auth_rate_limit_service.clear(rate_key)
    return _token_response(user, response)


@router.post("/refresh")
async def refresh_token(
    payload: RefreshRequest,
    request: Request,
    response: Response,
):
    token = payload.refresh_token or request.cookies.get(REFRESH_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="刷新令牌无效或已过期")
    rotated = rotate_refresh_token(token)
    if not rotated:
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="刷新令牌无效或已过期")
    user_data, refresh_token, refresh_expires = rotated
    if payload.client_type == "mini":
        result = {"refresh_token": refresh_token}
    else:
        _set_refresh_cookie(response, refresh_token)
        result = {}
    result.update({
        "access_token": create_access_token(
            user_id=user_data["user_id"],
            username=user_data["username"],
            role=user_data["role"],
            auth_epoch=user_data["auth_epoch"],
        ),
        "access_token_expires_at": (
            datetime.now(timezone.utc)
            + timedelta(minutes=Config.JWT_ACCESS_TOKEN_EXPIRE_MINUTES)
        ).isoformat(),
        "refresh_expires_at": refresh_expires.isoformat(),
        "token_type": "bearer",
        "user": {
            key: value
            for key, value in user_data.items()
            if key != "auth_epoch"
        },
    })
    return result


@router.post("/logout")
async def logout(request: Request, response: Response):
    user = get_current_user(request)
    with DatabaseManager() as db:
        record = db.db.query(User).filter(User.user_id == user["user_id"]).first()
        record.auth_epoch = int(record.auth_epoch or 1) + 1
        db.db.commit()
    revoke_all_refresh_tokens(user["user_id"])
    _clear_refresh_cookie(response)
    return {"message": "已退出登录，所有旧访问令牌已失效"}


@router.post("/password-reset/request")
async def request_password_reset(
    payload: PasswordResetRequestModel,
    request: Request,
):
    rate_key = f"password-reset:{request.client.host if request.client else 'unknown'}"
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="请求过于频繁，请稍后重试")
    auth_rate_limit_service.record_failure(rate_key)
    with DatabaseManager() as db:
        user = get_user_by_username(db, payload.account)
        if not user and "@" in payload.account:
            user = db.query(User).filter(User.email == payload.account).first()
        if not user:
            return {"message": "如果账号存在，重置方式将发送到已绑定联系方式"}
        token, expires_at = create_password_reset_token(user.user_id)
    response = {
        "message": "如果账号存在，重置方式将发送到已绑定联系方式",
        "expires_at": expires_at.isoformat(),
    }
    if user.email:
        delivered = await asyncio.to_thread(
            notification_delivery_service.send_email,
            user.email,
            "心屿密码重置",
            f"你的密码重置令牌有效期 30 分钟：{token}",
        )
        response["delivery_attempted"] = True
        response["delivery_succeeded"] = delivered
    if Config.AUTH_EXPOSE_RESET_TOKEN:
        response["reset_token"] = token
    return response


@router.post("/password-reset/confirm")
async def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    response: Response,
):
    try:
        validate_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not consume_password_reset_token(
        payload.token,
        hash_password(payload.new_password),
    ):
        raise HTTPException(status_code=400, detail="重置令牌无效或已过期")
    _clear_refresh_cookie(response)
    return {
        "message": "密码已重置",
        "sessions_preserved": False,
        "reauthenticate_required": True,
        "history_preserved": True,
    }


@router.post("/change-password")
async def change_password(
    payload: PasswordChangeRequest,
    request: Request,
    response: Response,
):
    current_user = get_current_user(request)
    try:
        validate_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    with DatabaseManager() as db:
        user = (
            db.db.query(User)
            .filter(User.user_id == current_user["user_id"])
            .first()
        )
        if not user:
            raise HTTPException(status_code=404, detail="用户不存在")
        if not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(status_code=401, detail="当前密码不正确")
        if verify_password(payload.new_password, user.password_hash):
            raise HTTPException(status_code=422, detail="新密码不能与当前密码相同")
        user.password_hash = hash_password(payload.new_password)
        user.auth_epoch = int(user.auth_epoch or 1) + 1
        db.db.query(AdminPasswordResetSecret).filter(
            AdminPasswordResetSecret.user_id == user.user_id
        ).delete(synchronize_session=False)
        db.db.commit()
    revoke_all_refresh_tokens(current_user["user_id"])
    _clear_refresh_cookie(response)
    return {
        "message": "登录密码已修改",
        "sessions_preserved": False,
        "reauthenticate_required": True,
        "history_preserved": True,
    }


@router.put("/contacts")
async def update_contacts(payload: ContactUpdateRequest, request: Request):
    user_id = get_current_user(request)["user_id"]
    with DatabaseManager() as db:
        user = db.db.query(User).filter(User.user_id == user_id).first()
        if payload.email is not None:
            user.email = payload.email.strip()
            user.email_verified = False
        if payload.phone is not None:
            user.phone = payload.phone.strip()
            user.phone_verified = False
        db.db.commit()
    return {"message": "联系方式已更新，请完成验证"}


@router.post("/verify/request")
async def request_verification(payload: VerificationRequestModel, request: Request):
    if payload.channel not in {"email", "phone"}:
        raise HTTPException(status_code=422, detail="验证渠道必须是 email 或 phone")
    user_id = get_current_user(request)["user_id"]
    rate_key = f"verification:{user_id}"
    if auth_rate_limit_service.is_limited(rate_key):
        raise HTTPException(status_code=429, detail="验证请求过于频繁，请稍后重试")
    auth_rate_limit_service.record_failure(rate_key)
    code, expires_at = create_verification_code(
        user_id,
        payload.channel,
        payload.target.strip(),
    )
    response = {
        "message": "验证码已生成，生产环境应通过邮件或短信发送",
        "expires_at": expires_at.isoformat(),
    }
    if payload.channel == "email":
        response["delivery_succeeded"] = await asyncio.to_thread(
            notification_delivery_service.send_email,
            payload.target,
            "心屿联系方式验证",
            f"你的验证码是 {code}，10 分钟内有效。",
        )
        response["delivery_attempted"] = True
    elif payload.channel == "phone":
        response["delivery_succeeded"] = await asyncio.to_thread(
            notification_delivery_service.send_sms,
            payload.target,
            f"心屿验证码：{code}，10 分钟内有效。",
        )
        response["delivery_attempted"] = True
    if Config.AUTH_EXPOSE_VERIFICATION_CODE:
        response["verification_code"] = code
    return response


@router.post("/verify/confirm")
async def confirm_verification(payload: VerificationConfirmModel, request: Request):
    success = consume_verification_code(
        get_current_user(request)["user_id"],
        payload.channel,
        payload.code,
    )
    if not success:
        raise HTTPException(status_code=400, detail="验证码无效或已过期")
    return {"message": "联系方式验证成功"}


@router.get("/admin/users")
async def admin_list_users(
    request: Request,
    limit: int = 100,
    db: Session = Depends(get_db),
):
    require_roles(request, "admin", "super_admin")
    users = db.query(User).order_by(User.created_at.desc()).limit(
        max(1, min(limit, 500))
    )
    return {
        "users": [
            {
                **serialize_user(user),
                "disabled_reason": user.disabled_reason,
                "created_at": user.created_at.isoformat() if user.created_at else None,
            }
            for user in users
        ]
    }


@router.patch("/admin/users/{user_id}")
async def admin_update_user(
    user_id: str,
    payload: AdminUserUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    actor = require_roles(request, "admin", "super_admin")
    user = db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    revoke_sessions = False
    if user.role == "super_admin" and actor["role"] != "super_admin":
        raise HTTPException(status_code=403, detail="只有超级管理员可管理超级管理员")
    if actor["role"] == "admin" and user.role != "user":
        raise HTTPException(status_code=403, detail="普通管理员只能管理普通用户")
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not payload.is_active:
            user.auth_epoch = int(user.auth_epoch or 1) + 1
            revoke_sessions = True
    if payload.role is not None:
        if actor["role"] != "super_admin":
            raise HTTPException(status_code=403, detail="只有超级管理员可修改角色")
        if payload.role not in {"user", "admin", "super_admin"}:
            raise HTTPException(status_code=422, detail="无效角色")
        if actor["role"] != "super_admin" and payload.role == "super_admin":
            raise HTTPException(status_code=403, detail="无权授予超级管理员")
        user.role = payload.role
        user.auth_epoch = int(user.auth_epoch or 1) + 1
        revoke_sessions = True
    if payload.disabled_reason is not None:
        user.disabled_reason = payload.disabled_reason
    db.commit()
    if revoke_sessions:
        revoke_all_refresh_tokens(user.user_id)
    return serialize_user(user)


@router.get("/me")
async def me(request: Request):
    return get_current_user(request)


@router.get("/health")
async def auth_health():
    return {"status": "healthy", "service": "authentication"}
