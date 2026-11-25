"""RFC 6238 TOTP and one-time recovery-code helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import struct
import time
from typing import Iterable, List, Tuple
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken

from config import Config


DIGITS = 6
PERIOD_SECONDS = 30
SECRET_BYTES = 20
RECOVERY_CODE_COUNT = 8
MFA_ENCRYPTION_PREFIX = "mfaenc:v1:"

# TOTP 算法：HMAC-SHA1 + 30 秒周期 + 6 位数字，允许前后一个时间窗。
# 恢复码以 SHA-256 哈希保存，验证成功后立即从列表移除。
# 密钥优先使用 DATA_ENCRYPTION_KEY；未配置时回退到 JWT_SECRET_KEY。


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(SECRET_BYTES)).decode("ascii").rstrip("=")


def _normalize_secret(secret: str) -> bytes:
    value = (secret or "").strip().replace(" ", "").upper()
    padding = "=" * (-len(value) % 8)
    return base64.b32decode(value + padding)


def generate_totp(secret: str, timestamp: float | None = None) -> str:
    counter = int((timestamp if timestamp is not None else time.time()) // PERIOD_SECONDS)
    digest = hmac.new(
        _normalize_secret(secret),
        struct.pack(">Q", counter),
        hashlib.sha1,
    ).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10**DIGITS)).zfill(DIGITS)


def verify_totp(secret: str, code: str, window: int = 1) -> bool:
    normalized = "".join(ch for ch in str(code or "") if ch.isdigit())
    if len(normalized) != DIGITS:
        return False
    now = time.time()
    return any(
        hmac.compare_digest(generate_totp(secret, now + offset * PERIOD_SECONDS), normalized)
        for offset in range(-window, window + 1)
    )


def build_totp_uri(secret: str, account_name: str, issuer: str | None = None) -> str:
    issuer_name = issuer or Config.MFA_ISSUER
    label = quote(f"{issuer_name}:{account_name}", safe=":")
    return (
        f"otpauth://totp/{label}?secret={secret}"
        f"&issuer={quote(issuer_name)}&algorithm=SHA1&digits={DIGITS}"
        f"&period={PERIOD_SECONDS}"
    )


def _hash_recovery_code(code: str) -> str:
    normalized = "".join(ch for ch in str(code or "").upper() if ch.isalnum())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def generate_recovery_codes(count: int = RECOVERY_CODE_COUNT) -> Tuple[List[str], List[str]]:
    plain_codes: List[str] = []
    for _ in range(max(1, count)):
        raw = secrets.token_hex(5).upper()
        plain_codes.append(f"{raw[:5]}-{raw[5:]}")
    return plain_codes, [_hash_recovery_code(code) for code in plain_codes]


def verify_and_consume_recovery_code(
    code: str,
    stored_hashes: Iterable[str],
) -> Tuple[bool, List[str]]:
    hashes = [str(item) for item in stored_hashes]
    current = _hash_recovery_code(code)
    for index, expected in enumerate(hashes):
        if hmac.compare_digest(current, expected):
            return True, hashes[:index] + hashes[index + 1 :]
    return False, hashes


def recovery_hashes_to_json(hashes: Iterable[str]) -> str:
    return json.dumps(list(hashes), ensure_ascii=False)


def recovery_hashes_from_json(value: str | None) -> List[str]:
    if not value:
        return []
    try:
        parsed = json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return []
    return [str(item) for item in parsed] if isinstance(parsed, list) else []


def _mfa_fernet() -> Fernet:
    secret = (Config.DATA_ENCRYPTION_KEY or Config.JWT_SECRET_KEY or "").strip()
    if not secret:
        raise RuntimeError("缺少 MFA 数据加密密钥")
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
    return Fernet(key)


def protect_mfa_value(value: str | None) -> str | None:
    if value is None:
        return None
    token = _mfa_fernet().encrypt(str(value).encode("utf-8")).decode("ascii")
    return f"{MFA_ENCRYPTION_PREFIX}{token}"


def reveal_mfa_value(value: str | None) -> str | None:
    if value is None:
        return None
    if not str(value).startswith(MFA_ENCRYPTION_PREFIX):
        return value
    try:
        token = str(value)[len(MFA_ENCRYPTION_PREFIX) :]
        return _mfa_fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return None
