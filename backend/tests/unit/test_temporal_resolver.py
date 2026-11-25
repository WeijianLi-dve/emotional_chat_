"""Tests for relative-date resolution in memories."""

from datetime import datetime

from backend.utils.temporal_resolver import current_time_prompt, memory_temporal_note


def test_memory_tomorrow_is_resolved_from_recording_date():
    note = memory_temporal_note(
        "用户明天周六需要加班",
        "2026-11-20T10:00:00",
        now=datetime(2026, 11, 21, 9, 30),
    )

    assert "2026年11月21日 星期六" in note
    assert "是今天" in note


def test_current_time_prompt_contains_weekday():
    prompt = current_time_prompt(datetime(2026, 11, 21, 9, 30))

    assert "2026年11月21日 星期六" in prompt
    assert "相对时间" in prompt

