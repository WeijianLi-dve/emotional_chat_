"""A new user should receive a stable empty trend instead of a 404."""

import asyncio

from backend.routers import emotion_analysis


def test_empty_emotion_trend_is_a_successful_empty_state(monkeypatch):
    monkeypatch.setattr(
        emotion_analysis.sentiment_analyzer,
        "get_emotion_trend",
        lambda _user_id, window=10: {
            "trend": "unknown",
            "average_intensity": 0.0,
            "dominant_emotion": "neutral",
            "emotion_distribution": {},
            "warning": None,
        },
    )

    result = asyncio.run(
        emotion_analysis.get_emotion_trend("new-user", window=20)
    )

    assert result.trend == "stable"
    assert result.sample_size == 0
    assert result.average_intensity == 0
