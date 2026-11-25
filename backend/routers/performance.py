"""Authenticated performance metrics and cache-management endpoints."""

import asyncio
import platform
import time
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import text

from backend.auth.access import require_roles
from backend.database import DatabaseManager
from backend.logging_config import get_logger
from backend.services.performance_optimizer import (
    cache_manager,
    performance_optimizer,
    stream_handler,
)


router = APIRouter(prefix="/performance", tags=["性能监控"])
logger = get_logger(__name__)

# 性能接口区分只读指标和高风险操作：
# - metrics/system info 允许管理员查看。
# - cache clear 允许 admin。
# - optimization config 修改仅允许 super_admin。


def _database_probe() -> None:
    with DatabaseManager() as db:
        db.db.execute(text("SELECT 1"))


def _process_metrics() -> Dict[str, Any]:
    try:
        import psutil

        process = psutil.Process()
        return {
            "pid": process.pid,
            "memory_rss_bytes": process.memory_info().rss,
            "cpu_percent": process.cpu_percent(interval=None),
            "threads": process.num_threads(),
        }
    except ImportError:
        return {"available": False, "reason": "psutil not installed"}


@router.get("/metrics")
async def get_performance_metrics():
    return {
        "status": "success",
        "timestamp": datetime.utcnow().isoformat(),
        "cache_backend": performance_optimizer.cache_backend,
        "cache": performance_optimizer.get_performance_metrics(),
        "active_streams": len(stream_handler.get_active_streams()),
        "process": _process_metrics(),
    }


@router.get("/health")
async def health_check():
    database_ok = False
    database_error = None
    try:
        _database_probe()
        database_ok = True
    except Exception as exc:
        database_error = str(exc)

    cache_ok = False
    try:
        performance_optimizer.redis_client.setex("performance:health", 10, "ok")
        cache_ok = performance_optimizer.redis_client.get("performance:health") == "ok"
    except Exception:
        cache_ok = False

    status = "healthy" if database_ok and cache_ok else "degraded"
    return {
        "status": status,
        "checks": {
            "database": database_ok,
            "cache": cache_ok,
        },
        "database_error": database_error,
        "cache_backend": performance_optimizer.cache_backend,
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/cache/stats")
async def get_cache_stats():
    return {
        "status": "success",
        "backend": performance_optimizer.cache_backend,
        "cache_stats": cache_manager.get_cache_stats(),
    }


@router.post("/cache/clear")
async def clear_cache(request: Request, pattern: Optional[str] = None):
    require_roles(request, "admin", "super_admin")
    cache_manager.invalidate_pattern(pattern or "*")
    return {"status": "success", "message": "缓存已清理。"}


@router.get("/streams/active")
async def get_active_streams():
    streams = stream_handler.get_active_streams()
    return {"status": "success", "count": len(streams), "active_streams": streams}


@router.get("/optimization/config")
async def get_optimization_config(request: Request):
    require_roles(request, "admin", "super_admin")
    return {
        "status": "success",
        "config": {
            "cache_enabled": True,
            "cache_ttl": performance_optimizer.cache_ttl,
            "thread_pool_workers": performance_optimizer.thread_pool._max_workers,
            "cache_backend": performance_optimizer.cache_backend,
        },
    }


@router.post("/optimization/config")
async def update_optimization_config(config: Dict[str, Any], request: Request):
    require_roles(request, "super_admin")
    if "cache_ttl" in config:
        ttl = int(config["cache_ttl"])
        if ttl < 0:
            raise HTTPException(status_code=422, detail="cache_ttl 不能为负数")
        performance_optimizer.cache_ttl = ttl
    return {"status": "success", "message": "性能配置已更新。"}


@router.get("/benchmark")
async def run_benchmark(request: Request):
    require_roles(request, "admin", "super_admin")
    start = time.perf_counter()
    await asyncio.gather(*(asyncio.to_thread(_database_probe) for _ in range(5)))
    elapsed = time.perf_counter() - start
    return {
        "status": "success",
        "benchmark_results": {
            "database_queries": 5,
            "total_time_seconds": round(elapsed, 4),
            "queries_per_second": round(5 / elapsed, 2) if elapsed else None,
        },
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/system/info")
async def get_system_info(request: Request):
    require_roles(request, "admin", "super_admin")
    data = {
        "platform": platform.platform(),
        "python_version": platform.python_version(),
        "process": _process_metrics(),
        "timestamp": datetime.utcnow().isoformat(),
    }
    try:
        import psutil

        memory = psutil.virtual_memory()
        data["system"] = {
            "cpu_count": psutil.cpu_count(),
            "memory_total": memory.total,
            "memory_available": memory.available,
            "disk_usage_percent": psutil.disk_usage("/").percent,
        }
    except ImportError:
        data["system"] = {"available": False, "reason": "psutil not installed"}
    return data


@router.get("/")
async def performance_dashboard():
    return {
        "status": "success",
        "metrics": await get_performance_metrics(),
        "health": await health_check(),
    }
