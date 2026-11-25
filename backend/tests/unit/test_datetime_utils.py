"""Tests for API datetime normalization."""

from datetime import datetime, timezone, timedelta

from backend.utils.datetime_utils import utc_isoformat


def test_naive_database_datetime_is_marked_as_utc():
    assert utc_isoformat(datetime(2026, 11, 19, 9, 30)) == "2026-11-19T09:30:00Z"


def test_aware_datetime_is_converted_to_utc():
    local_time = datetime(
        2026,
        11,
        19,
        17,
        30,
        tzinfo=timezone(timedelta(hours=8)),
    )
    assert utc_isoformat(local_time) == "2026-11-19T09:30:00Z"


def test_none_remains_none():
    assert utc_isoformat(None) is None
