#!/usr/bin/env python3
"""Create and verify a database backup without touching the source database."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sqlite3
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote
import hashlib

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv

load_dotenv(PROJECT_ROOT / "config.env")

from backend.database import DATABASE_URL


def sqlite_path(url: str) -> Path:
    path = unquote(url.split("sqlite:///", 1)[1])
    return Path(path).resolve()


KEY_TABLES = {
    "users",
    "chat_sessions",
    "chat_messages",
    "memory_items",
    "user_personalization",
}


def _mysql_command_base() -> list[str]:
    executable = shutil.which("mysqldump")
    if not executable:
        raise RuntimeError(
            "未找到 mysqldump。请安装 MySQL 客户端后重试；"
            "当前不会生成伪成功备份。"
        )
    return [
        executable,
        "--single-transaction",
        "--quick",
        "--default-character-set=utf8mb4",
        f"--host={os.getenv('MYSQL_HOST', 'localhost')}",
        f"--port={os.getenv('MYSQL_PORT', '3306')}",
        f"--user={os.getenv('MYSQL_USER', 'root')}",
        os.getenv("MYSQL_DATABASE", "emotional_chat"),
    ]


def create_backup(output: Path) -> Path:
    output.parent.mkdir(parents=True, exist_ok=True)
    if DATABASE_URL.startswith("sqlite"):
        source = sqlite3.connect(sqlite_path(DATABASE_URL))
        target = sqlite3.connect(output)
        try:
            source.backup(target)
        finally:
            target.close()
            source.close()
        return output

    if not DATABASE_URL.startswith("mysql"):
        raise RuntimeError("仅支持 SQLite 和 MySQL 备份")
    command = _mysql_command_base()
    with output.open("wb") as handle:
        subprocess.run(
            command,
            stdout=handle,
            check=True,
            env={
                **os.environ,
                "MYSQL_PWD": os.getenv("MYSQL_PASSWORD", ""),
            },
        )
    return output


def verify_backup(path: Path) -> dict:
    if not path.exists() or path.stat().st_size == 0:
        return {"verified": False, "method": "file", "error": "备份文件为空"}
    if path.suffix != ".db":
        head = path.read_bytes()[:8192]
        text = head.decode("utf-8", errors="ignore")
        verified = (
            "CREATE TABLE" in text
            and "mysqldump:" not in text.lower()
            and len(head) > 100
        )
        return {
            "verified": verified,
            "method": "mysql_dump_signature",
            "size_bytes": path.stat().st_size,
        }
    connection = sqlite3.connect(path)
    try:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        tables = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        ]
    finally:
        connection.close()
    return {"verified": integrity == "ok", "integrity": integrity, "tables": tables}


def write_manifest(path: Path, result: dict) -> Path:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    manifest = {
        "backup": path.name,
        "sha256": digest,
        "size_bytes": path.stat().st_size,
        "created_at": datetime.now().isoformat(),
        "verification": result,
    }
    manifest_path = path.with_suffix(path.suffix + ".manifest.json")
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return manifest_path


def prune_backups(directory: Path, retention: int) -> list[Path]:
    if retention <= 0 or not directory.exists():
        return []
    backups = sorted(
        (
            item
            for item in directory.iterdir()
            if item.is_file() and item.suffix in {".db", ".sql"}
        ),
        key=lambda item: item.stat().st_mtime,
        reverse=True,
    )
    removed = []
    for item in backups[retention:]:
        item.unlink()
        manifest = item.with_suffix(item.suffix + ".manifest.json")
        if manifest.exists():
            manifest.unlink()
        removed.append(item)
    return removed


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output",
        default="",
    )
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument(
        "--retention",
        type=int,
        default=14,
        help="保留最近 N 份备份；0 表示不自动清理",
    )
    args = parser.parse_args()
    suffix = ".db" if DATABASE_URL.startswith("sqlite") else ".sql"
    output = Path(
        args.output
        or f"backups/xinyu-{datetime.now().strftime('%Y%m%d-%H%M%S')}{suffix}"
    ).resolve()
    if not args.verify_only:
        create_backup(output)
        print(f"backup_created={output}")
    result = verify_backup(output)
    manifest = write_manifest(output, result) if output.exists() else None
    if manifest:
        print(f"backup_manifest={manifest}")
    print(f"backup_verified={result['verified']}")
    print(f"backup_size_bytes={output.stat().st_size if output.exists() else 0}")
    removed = prune_backups(output.parent, args.retention)
    for item in removed:
        print(f"backup_pruned={item}")
    return 0 if result["verified"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
