"""Lightweight request metrics, request IDs, and model usage accounting."""

from __future__ import annotations

import threading
from collections import Counter, defaultdict
from typing import Dict


class ObservabilityService:
    """In-process request and model metrics used by /metrics and admin insights."""

    def __init__(self):
        self._lock = threading.Lock()
        self.requests = Counter()
        self.latency_sum = defaultdict(float)
        self.latency_count = Counter()
        self.model_calls = Counter()
        self.model_latency_sum = defaultdict(float)
        self.model_tokens = Counter()
        self.model_cost = 0.0

    def record_request(self, method: str, path: str, status: int, latency: float):
        key = (method, path, str(status))
        aggregate = (method, path)
        with self._lock:
            self.requests[key] += 1
            self.latency_sum[aggregate] += latency
            self.latency_count[aggregate] += 1

    def record_model(
        self,
        *,
        model: str,
        latency: float,
        input_tokens: int,
        output_tokens: int,
        cost: float,
    ):
        with self._lock:
            self.model_calls[model] += 1
            self.model_latency_sum[model] += latency
            self.model_tokens[("input", model)] += input_tokens
            self.model_tokens[("output", model)] += output_tokens
            self.model_cost += cost

    def prometheus(self) -> str:
        lines = [
            "# HELP xinyu_http_requests_total Total HTTP requests",
            "# TYPE xinyu_http_requests_total counter",
        ]
        with self._lock:
            for (method, path, status), count in self.requests.items():
                lines.append(
                    f'xinyu_http_requests_total{{method="{method}",'
                    f'path="{path}",status="{status}"}} {count}'
                )
            lines.extend(
                [
                    "# HELP xinyu_http_request_duration_seconds_sum Sum of request latency",
                    "# TYPE xinyu_http_request_duration_seconds_sum counter",
                ]
            )
            for (method, path), total in self.latency_sum.items():
                lines.append(
                    f'xinyu_http_request_duration_seconds_sum{{method="{method}",'
                    f'path="{path}"}} {total:.6f}'
                )
            lines.extend(
                [
                    "# HELP xinyu_http_request_duration_seconds_count Request latency samples",
                    "# TYPE xinyu_http_request_duration_seconds_count counter",
                ]
            )
            for (method, path), count in self.latency_count.items():
                lines.append(
                    f'xinyu_http_request_duration_seconds_count{{method="{method}",'
                    f'path="{path}"}} {count}'
                )
            lines.extend(
                [
                    "# HELP xinyu_model_calls_total Model requests",
                    "# TYPE xinyu_model_calls_total counter",
                ]
            )
            for model, count in self.model_calls.items():
                lines.append(
                    f'xinyu_model_calls_total{{model="{model}"}} {count}'
                )
            lines.extend(
                [
                    "# HELP xinyu_model_latency_seconds_sum Model latency",
                    "# TYPE xinyu_model_latency_seconds_sum counter",
                ]
            )
            for model, total in self.model_latency_sum.items():
                lines.append(
                    f'xinyu_model_latency_seconds_sum{{model="{model}"}} {total:.6f}'
                )
            lines.extend(
                [
                    "# HELP xinyu_model_tokens_total Estimated token counts",
                    "# TYPE xinyu_model_tokens_total counter",
                ]
            )
            for (direction, model), count in self.model_tokens.items():
                lines.append(
                    f'xinyu_model_tokens_total{{direction="{direction}",'
                    f'model="{model}"}} {count}'
                )
            lines.extend(
                [
                    "# HELP xinyu_model_cost_total Estimated model cost",
                    "# TYPE xinyu_model_cost_total counter",
                    f"xinyu_model_cost_total {self.model_cost:.6f}",
                ]
            )
        return "\n".join(lines) + "\n"

    def snapshot(self) -> Dict:
        with self._lock:
            return {
                "requests": dict(self.requests),
                "model_calls": dict(self.model_calls),
                "model_cost": round(self.model_cost, 6),
            }


observability_service = ObservabilityService()
