"""Authenticated news browsing API."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Query, Request

from backend.auth.access import enforce_user_rate_limit
from backend.services.admin_operations_service import admin_operations_service
from backend.services.news_service import (
    NEWS_CATEGORIES,
    NewsService,
    NewsUnavailableError,
)

router = APIRouter(prefix="/news", tags=["新闻资讯"])
news_service = NewsService()


@router.get("")
async def list_news(
    request: Request,
    category: str = Query(
        "general",
        pattern=r"^(general|technology|health|entertainment|science)$",
    ),
    limit: int = Query(6, ge=1, le=10),
    refresh: bool = False,
):
    enforce_user_rate_limit(
        request,
        action="news",
        max_attempts=30,
        window_seconds=60,
    )
    if not admin_operations_service.is_flag_enabled("news_enabled", True):
        raise HTTPException(status_code=503, detail="新闻功能暂时关闭")

    try:
        return await asyncio.to_thread(
            news_service.get_latest,
            category,
            limit,
            refresh=refresh,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except NewsUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/categories")
async def list_news_categories(request: Request):
    enforce_user_rate_limit(
        request,
        action="news-categories",
        max_attempts=60,
        window_seconds=60,
    )
    if not admin_operations_service.is_flag_enabled("news_enabled", True):
        raise HTTPException(status_code=503, detail="新闻功能暂时关闭")
    return {"categories": [{"key": key, "label": label} for key, label in NEWS_CATEGORIES.items()]}
