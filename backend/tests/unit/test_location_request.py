"""Tests for optional browser location coordinates."""

import pytest
from pydantic.v1 import ValidationError

from backend.models import ChatRequest


def test_chat_request_accepts_coordinate_pair():
    request = ChatRequest(
        message="我这里天气怎么样",
        latitude=31.2304,
        longitude=121.4737,
    )

    assert request.latitude == 31.2304
    assert request.longitude == 121.4737


def test_chat_request_rejects_partial_coordinates():
    with pytest.raises(ValidationError):
        ChatRequest(message="天气", latitude=31.2304)


def test_chat_request_rejects_out_of_range_coordinates():
    with pytest.raises(ValidationError):
        ChatRequest(message="天气", latitude=95, longitude=121)
    with pytest.raises(ValidationError):
        ChatRequest(message="天气", latitude=31, longitude=181)
