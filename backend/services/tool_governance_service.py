"""Rate limiting, caching, source scoring, and audit for tool calls."""

from __future__ import annotations

import hashlib
import json
import re
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Dict
from urllib.parse import urlparse

from backend.database import DatabaseManager, ToolInvocationAudit
from backend.auth.rate_limit_service import auth_rate_limit_service
from backend.utils.privacy import redact_sensitive_text


INJECTION_PATTERNS = (
    re.compile(r"ignore (?:all )?(?:previous|prior) instructions", re.I),
    re.compile(r"忽略(?:之前|以上|前面).{0,8}(?:指令|规则)"),
    re.compile(r"system prompt|开发者消息|泄露.{0,8}提示词", re.I),
    re.compile(r"执行以下(?:命令|操作)|调用.{0,8}工具", re.I),
)


class ToolGovernanceService:
    def __init__(self):
        self.window_seconds = 60
        self.max_calls_per_window = 20
        self.cache_ttl_seconds = 600
        self.calls = defaultdict(deque)
        self.cache: Dict[str, tuple[float, Dict[str, Any]]] = {}

    def execute(
        self,
        *,
        user_id: str,
        plugin_name: str,
        params: Dict[str, Any],
        plugin_manager,
    ) -> Dict[str, Any]:
        start = time.perf_counter()
        invocation_id = f"tool_{uuid.uuid4().hex}"
        status = "failed"
        try:
            self._check_rate_limit(user_id, plugin_name)
            cache_key = self._cache_key(plugin_name, params)
            cached = self.cache.get(cache_key)
            if cached and cached[0] > time.time():
                result = cached[1]
                status = "cache_hit"
            else:
                result = plugin_manager.execute_plugin(plugin_name, **params)
                status = "success" if "error" not in result else "failed"
                if plugin_name == "web_search_serper":
                    result = self._score_search_result(result)
                if status == "success":
                    self.cache[cache_key] = (
                        time.time() + self.cache_ttl_seconds,
                        result,
                    )
            return result
        finally:
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            try:
                with DatabaseManager() as db:
                    db.db.add(
                        ToolInvocationAudit(
                            invocation_id=invocation_id,
                            user_id=user_id,
                            tool_name=plugin_name,
                            status=status,
                            params_redacted=redact_sensitive_text(
                                json.dumps(params, ensure_ascii=False)
                            )[:1000],
                            source_metadata=json.dumps(
                                {
                                    "cache_ttl_seconds": self.cache_ttl_seconds,
                                    "rate_window_seconds": self.window_seconds,
                                }
                            ),
                            latency_ms=latency_ms,
                        )
                    )
                    db.db.commit()
            except Exception:
                pass

    def _check_rate_limit(self, user_id: str, plugin_name: str):
        key = f"tool:{user_id}:{plugin_name}"
        if auth_rate_limit_service.is_limited(
            key,
            max_attempts=self.max_calls_per_window,
            window_seconds=self.window_seconds,
        ):
            raise ValueError("工具调用过于频繁，请稍后重试")
        auth_rate_limit_service.record_failure(
            key,
            window_seconds=self.window_seconds,
        )

    def _cache_key(self, plugin_name: str, params: Dict[str, Any]) -> str:
        user_id = str(params.get("user_id") or "anonymous")
        safe = {
            key: value
            for key, value in params.items()
            if key not in {"user_id", "latitude", "longitude"}
        }
        digest = hashlib.sha256(
            json.dumps(safe, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()
        return f"{plugin_name}:{user_id}:{digest}"

    def _score_search_result(self, result: Dict[str, Any]) -> Dict[str, Any]:
        scored = []
        for item in result.get("results", []):
            link = item.get("link", "")
            snippet = item.get("snippet", "")
            domain = urlparse(link).hostname or ""
            trust = 55
            if domain.endswith((".gov.cn", ".edu.cn", ".gov", ".edu")):
                trust = 90
            elif domain.startswith(("www.", "news.")):
                trust = 70
            elif domain:
                trust = 60
            injection_risk = any(
                pattern.search(f"{item.get('title', '')} {snippet}")
                for pattern in INJECTION_PATTERNS
            )
            scored.append(
                {
                    **item,
                    "domain": domain,
                    "trust_score": 20 if injection_risk else trust,
                    "prompt_injection_risk": injection_risk,
                }
            )
        result["results"] = sorted(
            scored,
            key=lambda item: item.get("trust_score", 0),
            reverse=True,
        )
        return result


tool_governance_service = ToolGovernanceService()
