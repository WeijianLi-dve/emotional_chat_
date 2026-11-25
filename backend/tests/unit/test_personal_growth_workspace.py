"""Unit tests for personal memory graph, archive, coach, and library."""

import pytest

from backend.services.growth_insight_service import GrowthInsightService
from backend.services.memory_knowledge_graph_service import MemoryKnowledgeGraphService
from backend.services.personal_growth_workspace_service import (
    SELF_HELP_CONTENT,
    personal_growth_workspace_service,
)


def test_weekly_archive_windows_are_supported():
    windows = GrowthInsightService._period_windows("week", 3)

    assert len(windows) == 3
    assert all(label.endswith(tuple(str(number).zfill(2) for number in range(1, 54)))
               or "-W" in label for label, _start, _end in windows)
    assert all((end - start).days == 7 for _label, start, end in windows)


def test_memory_graph_detects_person_labels_and_keywords():
    assert MemoryKnowledgeGraphService._person_label("用户和母亲关系紧张") == "母亲"
    keywords = MemoryKnowledgeGraphService._keywords("睡眠不足 工作压力 睡眠")

    assert "睡眠" in keywords
    assert "工作压力" in keywords


def test_self_help_catalog_contains_required_categories():
    categories = {item["category"] for item in SELF_HELP_CONTENT}

    assert {"breathing", "meditation", "sleep", "exercise", "journal"} <= categories
    assert personal_growth_workspace_service._require_content("breathing_4_6")[
        "duration_seconds"
    ] == 180


def test_unknown_self_help_content_is_rejected():
    with pytest.raises(LookupError):
        personal_growth_workspace_service._require_content("missing")
