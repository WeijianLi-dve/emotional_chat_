#!/usr/bin/env python3
"""Validate the shared-state prerequisites for running multiple API workers."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import inspect

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))
load_dotenv(PROJECT_ROOT / "config.env")

from backend.database import DATABASE_BACKEND, DATABASE_URL, engine


REQUIRED_TABLES = {
    "rate_limit_buckets",
    "background_tasks",
    "scheduler_locks",
}


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--allow-sqlite", action="store_true")
    parser.add_argument("--require-redis-cache", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    failures = []
    warnings = []

    if DATABASE_BACKEND != "mysql":
        message = "多 worker 生产部署必须使用共享 MySQL，当前不是 MySQL"
        (warnings if args.allow_sqlite else failures).append(message)
    if os.getenv("USE_SQLITE_FALLBACK", "0").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }:
        message = "生产环境必须设置 USE_SQLITE_FALLBACK=0"
        (warnings if args.allow_sqlite else failures).append(message)

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    missing_tables = sorted(REQUIRED_TABLES - existing_tables)
    if missing_tables:
        failures.append(f"缺少共享状态表: {', '.join(missing_tables)}")

    redis_enabled = os.getenv("RAG_REDIS_CACHE_ENABLED", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    if not redis_enabled:
        message = (
            "RAG 查询缓存仍使用进程内 LRU；如需跨 worker 一致命中，"
            "请设置 RAG_REDIS_CACHE_ENABLED=1 和 RAG_REDIS_URL"
        )
        (failures if args.require_redis_cache else warnings).append(message)

    result = {
        "ready": not failures,
        "database_backend": DATABASE_BACKEND,
        "database_scheme": DATABASE_URL.split(":", 1)[0],
        "shared_tables": sorted(REQUIRED_TABLES & existing_tables),
        "redis_rag_cache": redis_enabled,
        "failures": failures,
        "warnings": warnings,
    }
    print(result)
    return 0 if result["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
