#!/usr/bin/env python3
"""Create superAdmin and admin test users with a random local password."""

import argparse
import os
import secrets
import stat
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from backend.auth.security import hash_password
from backend.auth.service import get_user_by_username
from backend.database import SessionLocal, User


def upsert_user(db, username: str, password: str, role: str) -> None:
    user = get_user_by_username(db, username)
    if user is None:
        user = User(
            user_id=username,
            username=username,
            password_hash=hash_password(password),
            role=role,
            is_active=True,
        )
        db.add(user)
    else:
        user.user_id = username
        user.password_hash = hash_password(password)
        user.role = role
        user.is_active = True
    db.commit()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--credentials-file",
        default="data/test_users_credentials.txt",
    )
    parser.add_argument("--reset-password", action="store_true")
    args = parser.parse_args()

    credentials_path = Path(args.credentials_file)
    if credentials_path.exists() and not args.reset_password:
        print(f"credentials_exist={credentials_path}")
        return 0

    password = secrets.token_urlsafe(18) + "aA1!"
    with SessionLocal() as db:
        upsert_user(db, "superAdmin", password, "super_admin")
        upsert_user(db, "admin", password, "admin")

    credentials_path.parent.mkdir(parents=True, exist_ok=True)
    credentials_path.write_text(
        "superAdmin\n"
        f"password={password}\n"
        "\n"
        "admin\n"
        f"password={password}\n",
        encoding="utf-8",
    )
    os.chmod(credentials_path, stat.S_IRUSR | stat.S_IWUSR)
    print(f"created_users=superAdmin,admin credentials_file={credentials_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
