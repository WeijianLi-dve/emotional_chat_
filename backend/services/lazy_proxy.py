"""Lazy service proxy used to keep route imports free of heavy side effects."""

from __future__ import annotations

from threading import Lock
from typing import Any, Callable


class LazyServiceProxy:
    """Instantiate a service on first use and then behave like that instance."""

    def __init__(self, factory: Callable[[], Any]):
        self._factory = factory
        self._instance: Any = None
        self._lock = Lock()

    def _get_instance(self) -> Any:
        if self._instance is None:
            with self._lock:
                if self._instance is None:
                    self._instance = self._factory()
        return self._instance

    def __getattr__(self, name: str) -> Any:
        return getattr(self._get_instance(), name)

    def __repr__(self) -> str:
        state = "initialized" if self._instance is not None else "lazy"
        return f"<LazyServiceProxy {state}>"
