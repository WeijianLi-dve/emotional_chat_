"""Datetime serialization helpers for API responses."""

from datetime import datetime, timezone
from typing import Optional


def utc_isoformat(value: Optional[datetime]) -> Optional[str]:
    """Serialize database datetimes as explicit UTC ISO-8601 strings."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
