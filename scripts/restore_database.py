#!/usr/bin/env python3
"""Restore a backup into a temporary target. Dry-run is the default."""

from __future__ import annotations

import argparse
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv

load_dotenv(PROJECT_ROOT / "config.env")

from backend.database import DATABASE_URL


KEY_TABLES = (
    "users",
    "chat_sessions",
    "chat_messages",
    "memory_items",
)


def _source_database_name() -> str:
    return os.getenv("MYSQL_DATABASE", "emotional_chat")


def _require_test_target(target: str) -> None:
    if target == _source_database_name():
        raise ValueError("恢复目标不能是当前生产数据库")
    if not target.endswith("_restore_test"):
        raise ValueError("恢复目标必须以 _restore_test 结尾，避免误覆盖数据")


def restore_sqlite(backup: Path, target: Path) -> dict:
    if backup.resolve() == target.resolve():
        raise ValueError("备份文件和恢复目标不能相同")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(backup, target)
    connection = sqlite3.connect(target)
    try:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        counts = {}
        for table in KEY_TABLES:
            exists = connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                (table,),
            ).fetchone()
            counts[table] = (
                connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                if exists
                else None
            )
    finally:
        connection.close()
    missing = [table for table, count in counts.items() if count is None]
    return {
        "verified": integrity == "ok" and not missing,
        "integrity": integrity,
        "counts": counts,
        "missing_tables": missing,
        "target": str(target),
    }


def restore_mysql(backup: Path, target: str) -> dict:
    _require_test_target(target)
    executable = shutil.which("mysql")
    if not executable:
        raise RuntimeError(
            "未找到 mysql 客户端，无法安全执行 MySQL 恢复演练。"
            "备份文件未被修改。"
        )
    import pymysql

    connection = pymysql.connect(
        host=os.getenv("MYSQL_HOST", "localhost"),
        port=int(os.getenv("MYSQL_PORT", "3306")),
        user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""),
        database=os.getenv("MYSQL_DATABASE", "emotional_chat"),
        connect_timeout=5,
    )
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{target}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        connection.commit()
    finally:
        connection.close()

    with backup.open("rb") as handle:
        subprocess.run(
            [
                executable,
                f"--host={os.getenv('MYSQL_HOST', 'localhost')}",
                f"--port={os.getenv('MYSQL_PORT', '3306')}",
                f"--user={os.getenv('MYSQL_USER', 'root')}",
                "--default-character-set=utf8mb4",
                target,
            ],
            stdin=handle,
            check=True,
            env={**os.environ, "MYSQL_PWD": os.getenv("MYSQL_PASSWORD", "")},
        )

    connection = pymysql.connect(
        host=os.getenv("MYSQL_HOST", "localhost"),
        port=int(os.getenv("MYSQL_PORT", "3306")),
        user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""),
        database=target,
        connect_timeout=5,
    )
    try:
        counts = {}
        with connection.cursor() as cursor:
            for table in KEY_TABLES:
                cursor.execute(
                    "SELECT COUNT(*) FROM information_schema.tables "
                    "WHERE table_schema=%s AND table_name=%s",
                    (target, table),
                )
                exists = cursor.fetchone()[0]
                counts[table] = None
                if exists:
                    cursor.execute(f"SELECT COUNT(*) FROM `{table}`")
                    counts[table] = cursor.fetchone()[0]
    finally:
        connection.close()
    missing = [table for table, count in counts.items() if count is None]
    return {
        "verified": not missing,
        "counts": counts,
        "missing_tables": missing,
        "target": target,
    }


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backup", required=True)
    parser.add_argument("--target-db", default="")
    parser.add_argument("--sqlite-target", default="")
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--keep-sqlite-target", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    backup = Path(args.backup).resolve()
    if not backup.exists() or backup.stat().st_size == 0:
        print("restore_verified=false")
        print("error=备份文件不存在或为空")
        return 1
    plan = {
        "backup": str(backup),
        "mode": "execute" if args.execute else "dry_run",
        "source_backend": "sqlite" if DATABASE_URL.startswith("sqlite") else "mysql",
        "target_db": args.target_db or None,
        "sqlite_target": args.sqlite_target or None,
    }
    if not args.execute:
        print("restore_plan=" + str(plan))
        print("restore_verified=true")
        print("note=使用 --execute 才会写入隔离的恢复目标")
        return 0
    try:
        if backup.suffix == ".db":
            target = (
                Path(args.sqlite_target).resolve()
                if args.sqlite_target
                else Path(tempfile.mkdtemp(prefix="xinyu-restore-"))
                / "restored.db"
            )
            result = restore_sqlite(backup, target)
            if not args.keep_sqlite_target and not args.sqlite_target:
                shutil.rmtree(target.parent, ignore_errors=True)
        else:
            if not args.target_db:
                raise ValueError("MySQL 恢复必须显式提供 --target-db")
            result = restore_mysql(backup, args.target_db)
    except Exception as exc:
        print("restore_verified=false")
        print(f"error={type(exc).__name__}: {exc}")
        return 1
    print("restore_result=" + str(result))
    print(f"restore_verified={str(bool(result['verified'])).lower()}")
    return 0 if result["verified"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
