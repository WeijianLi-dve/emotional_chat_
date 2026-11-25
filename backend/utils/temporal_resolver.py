"""Resolve relative dates inside memories using their recording time."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo


WEEKDAY_NAMES = ("星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日")
RELATIVE_DAYS = {
    "前天": -2,
    "昨天": -1,
    "今天": 0,
    "明天": 1,
    "后天": 2,
}
LOCAL_TIMEZONE = ZoneInfo("Asia/Shanghai")


def _to_local_naive(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None)


def format_datetime_cn(value: datetime) -> str:
    return (
        f"{value.year}年{value.month}月{value.day}日 "
        f"{WEEKDAY_NAMES[value.weekday()]}"
    )


def current_time_prompt(now: Optional[datetime] = None) -> str:
    value = now or datetime.now()
    if value.tzinfo is not None:
        value = value.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None)
    return (
        f"当前时间：{format_datetime_cn(value)} {value.strftime('%H:%M')}。"
        "所有“今天、明天、后天、昨天、下周”等相对时间必须以当前时间为基准。"
    )


def memory_temporal_note(
    text: str,
    timestamp: Optional[str],
    *,
    now: Optional[datetime] = None,
) -> str:
    reference = parse_datetime(timestamp)
    if reference is None:
        return ""
    reference = _to_local_naive(reference)
    if now is None:
        current = datetime.now(LOCAL_TIMEZONE).replace(tzinfo=None)
    elif now.tzinfo is None:
        # Callers pass datetime.now() as the local wall clock.
        current = now
    else:
        current = now.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None)
    notes = []
    for phrase, offset in RELATIVE_DAYS.items():
        if phrase not in (text or ""):
            continue
        target = reference + timedelta(days=offset)
        status = (
            "是今天"
            if target.date() == current.date()
            else "已经过去"
            if target.date() < current.date()
            else "尚未到来"
        )
        notes.append(
            f"记忆中的“{phrase}”指 {format_datetime_cn(target)}，"
            f"相对当前时间{status}"
        )
    if not notes:
        return ""
    return f"记录于 {format_datetime_cn(reference)}；" + "；".join(notes)


def parse_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).replace(
            tzinfo=None
        )
    except (TypeError, ValueError):
        return None

