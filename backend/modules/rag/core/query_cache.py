"""Small thread-safe TTL cache for high-frequency RAG retrievals."""

from __future__ import annotations

import copy
import json
import logging
import os
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


@dataclass
class _CacheEntry:
    value: Any
    expires_at: float


class RagQueryCache:
    """In-process LRU/TTL cache with explicit namespace invalidation."""

    def __init__(
        self,
        *,
        ttl_seconds: int = 300,
        max_entries: int = 256,
        redis_client: Any = None,
        namespace: str = "xinyu:rag:cache",
    ):
        self.ttl_seconds = max(1, int(ttl_seconds))
        self.max_entries = max(1, int(max_entries))
        self.namespace = namespace.rstrip(":") + ":"
        self._entries: OrderedDict[str, _CacheEntry] = OrderedDict()
        self._lock = threading.RLock()
        self._redis_client = redis_client or self._load_redis_client()
        self.backend = "redis" if self._redis_client is not None else "memory"
        self.hits = 0
        self.misses = 0

    @staticmethod
    def _load_redis_client() -> Any:
        enabled = os.getenv("RAG_REDIS_CACHE_ENABLED", "").strip().lower()
        if enabled not in {"1", "true", "yes", "on"}:
            return None
        redis_url = os.getenv("RAG_REDIS_URL") or os.getenv("REDIS_URL")
        if not redis_url:
            return None
        try:
            import redis

            client = redis.from_url(redis_url, decode_responses=True)
            client.ping()
            return client
        except Exception as exc:
            logger.warning("Redis RAG 缓存不可用，回退进程内缓存: %s", exc)
            return None

    def _redis_key(self, key: str) -> str:
        return f"{self.namespace}{key}"

    def get(self, key: str) -> Optional[Any]:
        if self._redis_client is not None:
            try:
                raw = self._redis_client.get(self._redis_key(key))
                if raw is None:
                    self.misses += 1
                    return None
                self.hits += 1
                return json.loads(raw)
            except Exception as exc:
                logger.warning("Redis RAG 缓存读取失败，回退进程内缓存: %s", exc)
                self.backend = "memory"
                self._redis_client = None
        now = time.monotonic()
        with self._lock:
            entry = self._entries.get(key)
            if not entry:
                self.misses += 1
                return None
            if entry.expires_at <= now:
                self._entries.pop(key, None)
                self.misses += 1
                return None
            self._entries.move_to_end(key)
            self.hits += 1
            return copy.deepcopy(entry.value)

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        ttl = max(1, int(ttl_seconds or self.ttl_seconds))
        if self._redis_client is not None:
            try:
                self._redis_client.setex(
                    self._redis_key(key),
                    ttl,
                    json.dumps(value, ensure_ascii=False),
                )
                return
            except Exception as exc:
                logger.warning("Redis RAG 缓存写入失败，回退进程内缓存: %s", exc)
                self.backend = "memory"
                self._redis_client = None
        with self._lock:
            self._entries[key] = _CacheEntry(
                value=copy.deepcopy(value),
                expires_at=time.monotonic() + ttl,
            )
            self._entries.move_to_end(key)
            while len(self._entries) > self.max_entries:
                self._entries.popitem(last=False)

    def invalidate(self, prefix: str = "") -> int:
        if self._redis_client is not None:
            pattern = self._redis_key(prefix) + "*"
            removed = 0
            try:
                batch = []
                for key in self._redis_client.scan_iter(match=pattern, count=100):
                    batch.append(key)
                    if len(batch) >= 100:
                        removed += int(self._redis_client.delete(*batch))
                        batch = []
                if batch:
                    removed += int(self._redis_client.delete(*batch))
                if not prefix:
                    self.hits = 0
                    self.misses = 0
                return removed
            except Exception as exc:
                logger.warning("Redis RAG 缓存清理失败，回退进程内缓存: %s", exc)
                self.backend = "memory"
                self._redis_client = None
        with self._lock:
            keys = [
                key
                for key in self._entries
                if not prefix or key.startswith(prefix)
            ]
            for key in keys:
                self._entries.pop(key, None)
            if not prefix:
                self.hits = 0
                self.misses = 0
            return len(keys)

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            total = self.hits + self.misses
            entry_count = len(self._entries)
            if self._redis_client is not None:
                try:
                    entry_count = sum(
                        1
                        for _ in self._redis_client.scan_iter(
                            match=self._redis_key("") + "*",
                            count=200,
                        )
                    )
                except Exception:
                    self.backend = "memory"
                    self._redis_client = None
            return {
                "backend": self.backend,
                "namespace": self.namespace.rstrip(":"),
                "entries": entry_count,
                "max_entries": self.max_entries,
                "ttl_seconds": self.ttl_seconds,
                "hits": self.hits,
                "misses": self.misses,
                "hit_rate": round(self.hits / total, 4) if total else 0.0,
            }

