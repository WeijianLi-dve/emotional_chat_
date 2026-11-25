#!/usr/bin/env python3
"""Copy user authentication records from a legacy SQLite database to MySQL."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, func, inspect, text
from sqlalchemy.orm import sessionmaker


PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


USER_COLUMNS = (
    "user_id",
    "username",
    "password_hash",
    "email",
    "phone",
    "email_verified",
    "phone_verified",
    "disabled_reason",
    "auth_epoch",
    "mfa_enabled",
    "mfa_secret",
    "mfa_recovery_codes",
    "sso_provider",
    "sso_subject",
    "sso_email",
    "role",
    "created_at",
    "updated_at",
    "is_active",
)


def _load_rows(source_path: Path, usernames: set[str]) -> list[dict]:
    engine = create_engine(f"sqlite:///{source_path}")
    with engine.connect() as connection:
        if not inspect(connection).has_table("users"):
            raise RuntimeError("源 SQLite 数据库不存在 users 表")
        source_columns = {
            column["name"]
            for column in inspect(connection).get_columns("users")
        }
        selected = [column for column in USER_COLUMNS if column in source_columns]
        rows = connection.execute(
            text(
                f"SELECT {', '.join(selected)} FROM users ORDER BY id"
            )
        ).mappings()
        result = []
        for row in rows:
            username = str(row.get("username") or "").strip()
            if not username:
                continue
            if usernames and username.lower() not in usernames:
                continue
            result.append(dict(row))
        return result


def migrate(
    source_path: Path,
    *,
    usernames: set[str],
    overwrite_passwords: bool,
    apply: bool,
) -> list[tuple[str, str]]:
    """Return ``(username, action)`` pairs without exposing credentials."""
    load_dotenv(PROJECT_ROOT / "config.env")
    from backend.database import SessionLocal, User

    source_rows = _load_rows(source_path, usernames)
    actions: list[tuple[str, str]] = []
    with SessionLocal() as db:
        for row in source_rows:
            username = str(row["username"]).strip()
            target = (
                db.query(User)
                .filter(func.lower(User.username) == username.lower())
                .first()
            )
            if target is not None and not overwrite_passwords:
                actions.append((username, "exists"))
                continue
            is_new = target is None
            if target is None:
                target = User(username=username)
                db.add(target)
                action = "created"
            else:
                action = "updated"

            for column in USER_COLUMNS:
                if (
                    column == "password_hash"
                    and not overwrite_passwords
                    and not is_new
                ):
                    continue
                if column in row:
                    setattr(target, column, row[column])
            target.user_id = target.user_id or username
            target.username = username
            target.auth_epoch = int(target.auth_epoch or 1)
            target.is_active = bool(target.is_active)
            actions.append((username, action))

        if apply:
            db.commit()
        else:
            db.rollback()
    return actions


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--source",
        default=str(PROJECT_ROOT / "data" / "emotional_chat_local.db"),
    )
    parser.add_argument(
        "--username",
        action="append",
        default=[],
        help="仅迁移指定用户名，可重复传入",
    )
    parser.add_argument(
        "--overwrite-passwords",
        action="store_true",
        help="覆盖 MySQL 中已存在账号的密码和其他字段",
    )
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    source_path = Path(args.source)
    if not source_path.is_absolute():
        source_path = PROJECT_ROOT / source_path
    actions = migrate(
        source_path,
        usernames={item.lower() for item in args.username},
        overwrite_passwords=args.overwrite_passwords,
        apply=args.apply,
    )
    for username, action in actions:
        print(f"{username}: {action}")
    print(f"total={len(actions)} applied={bool(args.apply)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
