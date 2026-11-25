"""Unit tests for adaptive memory, trend, reminder, and blocker controls."""

from datetime import datetime
from types import SimpleNamespace

from backend.services.growth_insight_service import GrowthInsightService
from backend.services.growth_service import GrowthService
from backend.services.memory_maintenance_service import MemoryMaintenanceService
from backend.services.semantic_conflict_evaluation_service import (
    SemanticConflictEvaluationService,
)


def test_conflict_metrics_use_contradiction_as_positive_class():
    metrics = SemanticConflictEvaluationService.compute_metrics(
        [
            {"expected_relation": "contradiction", "predicted_relation": "contradiction"},
            {"expected_relation": "contradiction", "predicted_relation": "unrelated"},
            {"expected_relation": "consistent", "predicted_relation": "contradiction"},
            {"expected_relation": "unrelated", "predicted_relation": "unrelated"},
        ]
    )

    assert metrics["tp"] == 1
    assert metrics["fn"] == 1
    assert metrics["fp"] == 1
    assert metrics["tn"] == 1
    assert metrics["precision"] == 0.5
    assert metrics["recall"] == 0.5
    assert metrics["f1"] == 0.5
    assert metrics["accuracy"] == 0.5


def test_joint_memory_signal_values_feedback_and_recency():
    item = SimpleNamespace(
        access_count=8,
        emotion_intensity=8,
        user_confirmed=True,
    )
    feedback = [
        SimpleNamespace(rating=5, feedback_type="helpful"),
        SimpleNamespace(rating=4, feedback_type="helpful"),
    ]
    signal = MemoryMaintenanceService._joint_signal_components(
        item,
        recency_days=2,
        feedback_items=feedback,
    )

    assert signal["access"] == 0.916
    assert signal["recency"] > 0.98
    assert signal["emotion_intensity"] == 0.8
    assert signal["user_feedback"] == 0.938
    assert signal["joint_score"] > 0.85


def test_long_term_windows_support_month_quarter_and_year():
    months = GrowthInsightService._period_windows("month", 3)
    quarters = GrowthInsightService._period_windows("quarter", 3)
    years = GrowthInsightService._period_windows("year", 3)

    assert len(months) == 3
    assert len(quarters) == 3
    assert len(years) == 3
    assert months[-1][0] == datetime.utcnow().strftime("%Y-%m")
    assert quarters[-1][0].startswith(str(datetime.utcnow().year))
    assert years[-1][0] == str(datetime.utcnow().year)
    assert all(start < end for _key, start, end in months + quarters + years)


def test_blocker_classifier_detects_multiple_blocking_factors():
    blockers = GrowthService._classify_blocker(
        "最近睡眠不足，任务太大而且没时间，所以没有完成。"
    )
    assert "sleep_insufficient" in blockers
    assert "task_too_large" in blockers
    assert "time_constraint" in blockers


def test_quiet_hours_move_overnight_target_to_quiet_end():
    service = GrowthService()
    target = datetime(2026, 11, 20, 15, 30)  # 23:30 Asia/Shanghai
    adjusted = service._respect_quiet_hours(target, "22:00", "08:00")

    assert adjusted == datetime(2026, 11, 21, 0, 0)  # 08:00 Asia/Shanghai

