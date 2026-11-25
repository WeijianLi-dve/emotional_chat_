"""Opaque cursor helpers for management-console list endpoints."""

from __future__ import annotations

import base64
from typing import Any, Iterable


def encode_cursor(row_id: int | None) -> str | None:
    if row_id is None:
        return None
    raw = str(int(row_id)).encode("ascii")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode_cursor(cursor: str | None) -> int | None:
    if not cursor:
        return None
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        value = int(base64.urlsafe_b64decode(padded).decode("ascii"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise ValueError("分页游标无效") from exc
    return value if value > 0 else None


def page_payload(
    items: Iterable[dict[str, Any]],
    *,
    total: int,
    page_size: int,
    next_cursor: str | None,
    items_key: str = "items",
) -> dict[str, Any]:
    rows = list(items)
    return {
        items_key: rows,
        "items": rows,
        "total": max(0, int(total)),
        "next_cursor": next_cursor,
        "has_more": bool(next_cursor),
        "page_size": page_size,
    }
