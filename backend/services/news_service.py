"""Curated news retrieval with caching and safe external-content handling."""

from __future__ import annotations

import html
import re
from datetime import datetime, timezone
from threading import RLock
from time import monotonic
from typing import Any, Dict, Optional
from urllib.parse import urlparse

from backend.logging_config import get_logger
from backend.plugins.news_plugin import NewsPlugin
from config import Config

logger = get_logger(__name__)


NEWS_CATEGORIES: Dict[str, str] = {
    "general": "综合",
    "technology": "科技",
    "health": "健康",
    "entertainment": "娱乐",
    "science": "科学",
}


class NewsUnavailableError(RuntimeError):
    """Raised when no current or stale news content is available."""


class NewsService:
    """Fetch and normalize news while keeping upstream details private."""

    def __init__(
        self,
        plugin: Optional[NewsPlugin] = None,
        *,
        cache_ttl_seconds: Optional[int] = None,
    ):
        self.plugin = plugin or NewsPlugin()
        self.cache_ttl_seconds = max(
            30,
            int(
                cache_ttl_seconds
                if cache_ttl_seconds is not None
                else getattr(Config, "NEWS_CACHE_TTL_SECONDS", 300)
            ),
        )
        self._cache: Dict[tuple[str, int], Dict[str, Any]] = {}
        self._lock = RLock()

    @staticmethod
    def categories() -> list[Dict[str, str]]:
        return [{"key": key, "label": label} for key, label in NEWS_CATEGORIES.items()]

    def get_latest(
        self,
        category: str = "general",
        limit: int = 6,
        *,
        refresh: bool = False,
    ) -> Dict[str, Any]:
        normalized_category = (category or "general").strip().lower()
        if normalized_category not in NEWS_CATEGORIES:
            raise ValueError("不支持的新闻分类")

        normalized_limit = max(1, min(int(limit), 10))
        cache_key = (normalized_category, normalized_limit)
        now = monotonic()

        with self._lock:
            cached = self._cache.get(cache_key)
            if (
                cached
                and not refresh
                and now - float(cached["_cached_at"]) < self.cache_ttl_seconds
            ):
                return self._cached_response(cached, stale=False)

        with self._lock:
            cached = self._cache.get(cache_key)
            if (
                cached
                and not refresh
                and monotonic() - float(cached["_cached_at"]) < self.cache_ttl_seconds
            ):
                return self._cached_response(cached, stale=False)

            try:
                upstream = self.plugin.execute(
                    category=normalized_category,
                    count=normalized_limit,
                )
            except Exception:
                logger.exception("新闻插件执行失败")
                upstream = {"error": "news_upstream_error"}

            if not isinstance(upstream, dict) or upstream.get("error"):
                if cached:
                    logger.warning("实时新闻不可用，返回缓存内容")
                    return self._cached_response(
                        cached,
                        stale=True,
                        warning="实时新闻暂时不可用，当前显示最近一次缓存。",
                    )
                raise NewsUnavailableError("新闻服务暂不可用，请稍后重试")

            articles = self._normalize_articles(
                upstream.get("articles", []),
                normalized_limit,
            )
            if not articles:
                if cached:
                    logger.warning("实时新闻为空，返回缓存内容")
                    return self._cached_response(
                        cached,
                        stale=True,
                        warning="暂时没有获取到新内容，当前显示最近一次缓存。",
                    )
                raise NewsUnavailableError("暂时没有获取到新闻内容")

            cached_at = monotonic()
            response = {
                "category": normalized_category,
                "category_label": NEWS_CATEGORIES[normalized_category],
                "count": len(articles),
                "articles": articles,
                "source": str(upstream.get("source") or "公开新闻源")[:120],
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "cached": False,
                "stale": False,
                "warning": "",
                "_cached_at": cached_at,
            }
            self._cache[cache_key] = response
            return self._public_response(response)

    def _normalize_articles(
        self,
        articles: Any,
        limit: int,
    ) -> list[Dict[str, str]]:
        normalized: list[Dict[str, str]] = []
        seen: set[str] = set()

        for item in articles if isinstance(articles, list) else []:
            if not isinstance(item, dict):
                continue
            title = self._clean_text(item.get("title"), 240)
            if not title or title in seen:
                continue
            seen.add(title)
            normalized.append(
                {
                    "title": title,
                    "description": self._clean_text(
                        item.get("description"),
                        500,
                    ),
                    "url": self._safe_url(item.get("url")),
                    "published_at": self._clean_text(
                        item.get("published_at"),
                        100,
                    ),
                    "source": self._clean_text(item.get("source"), 120) or "公开新闻源",
                }
            )
            if len(normalized) >= limit:
                break

        return normalized

    @staticmethod
    def _clean_text(value: Any, max_length: int) -> str:
        text = html.unescape(str(value or ""))
        text = re.sub(r"<[^>]+>", " ", text)
        text = re.sub(r"\s+", " ", text).strip()
        return text[:max_length]

    @staticmethod
    def _safe_url(value: Any) -> str:
        url = str(value or "").strip()
        if not url or len(url) > 2000:
            return ""
        parsed = urlparse(url)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.netloc
            or parsed.username
            or parsed.password
        ):
            return ""
        return url

    @staticmethod
    def _public_response(response: Dict[str, Any]) -> Dict[str, Any]:
        return {key: value for key, value in response.items() if not key.startswith("_")}

    def _cached_response(
        self,
        cached: Dict[str, Any],
        *,
        stale: bool,
        warning: str = "",
    ) -> Dict[str, Any]:
        response = self._public_response(cached)
        response["cached"] = True
        response["stale"] = stale
        response["warning"] = warning
        # Cache timestamps must not leak the internal monotonic clock.
        response["fetched_at"] = cached.get("fetched_at")
        return response
