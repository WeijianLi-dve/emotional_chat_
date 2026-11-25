"""OpenAI-compatible implementation of the Runtime LLM protocol."""

from __future__ import annotations

import json
from typing import AsyncIterator, List, Optional

import httpx

from backend.modules.llm.harness import resolve_llm_settings
from backend.runtime.protocols.llm_client import AssistantEvent, TurnSummary
from backend.xinyu_prompt import XINYU_SYSTEM_PROMPT


class OpenAICompatibleRuntimeLLM:
    """Protocol adapter backed by the configured chat-completions endpoint."""

    def __init__(self, settings=None):
        self.settings = settings or resolve_llm_settings()
        self.model = self.settings.model
        self.api_key = self.settings.api_key
        self.base_url = self.settings.base_url.rstrip("/")

    def _payload(
        self,
        messages: list[dict],
        *,
        system_prompt: Optional[str],
        max_tokens: int,
        stream: bool,
    ):
        combined_system = XINYU_SYSTEM_PROMPT
        if system_prompt:
            combined_system += f"\n\n{system_prompt}"
        return {
            "model": self.model,
            "messages": [
                {"role": "system", "content": combined_system},
                *messages,
            ],
            "temperature": 0.7,
            "max_tokens": max_tokens,
            "stream": stream,
        }

    async def complete(
        self,
        messages: list[dict],
        tools: list[dict] | None = None,
        *,
        system_prompt: str | None = None,
        max_tokens: int = 4096,
    ) -> TurnSummary:
        if not self.api_key:
            return TurnSummary(text="我在这里倾听你的感受。能多告诉我一些吗？")
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                f"{self.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json=self._payload(
                    messages,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    stream=False,
                ),
            )
            response.raise_for_status()
            data = response.json()
        return TurnSummary(
            text=(data.get("choices") or [{}])[0].get("message", {}).get("content", ""),
            usage=data.get("usage") or {},
        )

    async def stream_turn(
        self,
        messages: list[dict],
        tools: list[dict] | None = None,
        *,
        system_prompt: str | None = None,
        max_tokens: int = 4096,
    ) -> AsyncIterator[AssistantEvent]:
        if not self.api_key:
            yield AssistantEvent(
                type="text_delta",
                text="我在这里倾听你的感受。能多告诉我一些吗？",
            )
            yield AssistantEvent(type="stop")
            return
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json=self._payload(
                    messages,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    stream=True,
                ),
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    payload = line[6:].strip()
                    if payload == "[DONE]":
                        break
                    try:
                        chunk = json.loads(payload)
                        delta = (chunk.get("choices") or [{}])[0].get("delta", {})
                    except (json.JSONDecodeError, IndexError):
                        continue
                    text = delta.get("content")
                    if text:
                        yield AssistantEvent(type="text_delta", text=text)
        yield AssistantEvent(type="stop")
