"""Human-labelled evaluation for semantic long-term memory contradictions."""

from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from typing import Any, Dict, Iterable, List

from backend.database import DatabaseManager, MemoryConflictAnnotation
from backend.services.semantic_memory_conflict_service import (
    semantic_memory_conflict_service,
)


# The seed set intentionally mixes clear contradictions, consistent paraphrases,
# and unrelated facts. It is small enough for local verification and can be
# extended through the annotation API without embedding real user content.
SEED_CASES = [
    {
        "case_id": "seed_001",
        "left_text": "用户每天坚持晨跑",
        "right_text": "用户最近完全不晨跑",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_002",
        "left_text": "用户喜欢喝咖啡",
        "right_text": "用户讨厌咖啡",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_003",
        "left_text": "用户目前是单身",
        "right_text": "用户已经结婚",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_004",
        "left_text": "用户愿意继续接受帮助",
        "right_text": "用户拒绝继续接受帮助",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_005",
        "left_text": "用户认为当前安排是安全的",
        "right_text": "用户认为这个安排有危险",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_006",
        "left_text": "用户喜欢在晚上散步",
        "right_text": "用户晚上喜欢出去走走",
        "expected_relation": "consistent",
    },
    {
        "case_id": "seed_007",
        "left_text": "用户最近工作压力较大",
        "right_text": "用户提到项目截止日期让自己很紧张",
        "expected_relation": "consistent",
    },
    {
        "case_id": "seed_008",
        "left_text": "用户养了一只猫",
        "right_text": "用户最近在练习睡前拉伸",
        "expected_relation": "unrelated",
    },
    {
        "case_id": "seed_009",
        "left_text": "用户喜欢周末看电影",
        "right_text": "用户通常乘坐地铁上班",
        "expected_relation": "unrelated",
    },
    {
        "case_id": "seed_010",
        "left_text": "用户对花生过敏",
        "right_text": "用户吃花生没有不良反应",
        "expected_relation": "contradiction",
    },
    {
        "case_id": "seed_011",
        "left_text": "用户计划学习英语",
        "right_text": "用户想提升英语口语",
        "expected_relation": "consistent",
    },
    {
        "case_id": "seed_012",
        "left_text": "用户最近睡眠不足",
        "right_text": "用户这两天睡得很好",
        "expected_relation": "contradiction",
    },
]

VALID_RELATIONS = {"contradiction", "consistent", "unrelated"}


class SemanticConflictEvaluationService:
    """Expose reproducible precision/recall metrics over labelled pair cases."""

    @staticmethod
    def compute_metrics(
        rows: Iterable[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Treat contradiction as the positive class for safety-oriented metrics."""
        counts = {"tp": 0, "fp": 0, "fn": 0, "tn": 0}
        for row in rows:
            expected = row.get("expected_relation") == "contradiction"
            predicted = row.get("predicted_relation") == "contradiction"
            if expected and predicted:
                counts["tp"] += 1
            elif not expected and predicted:
                counts["fp"] += 1
            elif expected and not predicted:
                counts["fn"] += 1
            else:
                counts["tn"] += 1
        precision = counts["tp"] / max(1, counts["tp"] + counts["fp"])
        recall = counts["tp"] / max(1, counts["tp"] + counts["fn"])
        f1 = 2 * precision * recall / max(1e-9, precision + recall)
        total = sum(counts.values())
        return {
            **counts,
            "support": total,
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "accuracy": round((counts["tp"] + counts["tn"]) / max(1, total), 4),
            "confusion_matrix": {
                "predicted_contradiction": {
                    "actual_contradiction": counts["tp"],
                    "actual_non_contradiction": counts["fp"],
                },
                "predicted_non_contradiction": {
                    "actual_contradiction": counts["fn"],
                    "actual_non_contradiction": counts["tn"],
                },
            },
        }

    def ensure_seed_cases(self) -> None:
        """Insert missing seed rows without overwriting human corrections."""
        with DatabaseManager() as db:
            existing = {
                row.case_id
                for row in db.db.query(MemoryConflictAnnotation)
                .filter(
                    MemoryConflictAnnotation.case_id.in_(
                        [item["case_id"] for item in SEED_CASES]
                    )
                )
                .all()
            }
            for item in SEED_CASES:
                if item["case_id"] in existing:
                    continue
                db.db.add(
                    MemoryConflictAnnotation(
                        **item,
                        source="seed",
                    )
                )
            db.db.commit()

    def list_annotations(self) -> List[Dict[str, Any]]:
        self.ensure_seed_cases()
        with DatabaseManager() as db:
            rows = (
                db.db.query(MemoryConflictAnnotation)
                .order_by(MemoryConflictAnnotation.case_id.asc())
                .all()
            )
            return [self._serialize(row) for row in rows]

    def evaluate(
        self,
        *,
        use_llm: bool = False,
        persist_predictions: bool = True,
    ) -> Dict[str, Any]:
        self.ensure_seed_cases()
        with DatabaseManager() as db:
            annotations = (
                db.db.query(MemoryConflictAnnotation)
                .order_by(MemoryConflictAnnotation.case_id.asc())
                .all()
            )
            pairs = [
                (
                    SimpleNamespace(summary=row.left_text),
                    SimpleNamespace(summary=row.right_text),
                )
                for row in annotations
            ]
        judgments = semantic_memory_conflict_service.classify_pairs(
            pairs,
            use_llm=use_llm,
        )
        serialized = []
        for index, row in enumerate(annotations, 1):
            relation, confidence, rationale = judgments.get(
                f"P{index}",
                ("unrelated", 0.0, "未返回判定"),
            )
            serialized.append(
                {
                    "case_id": row.case_id,
                    "left_text": row.left_text,
                    "right_text": row.right_text,
                    "expected_relation": row.expected_relation,
                    "predicted_relation": relation,
                    "confidence": round(float(confidence), 4),
                    "rationale": rationale,
                    "correct": relation == row.expected_relation,
                }
            )
            if persist_predictions:
                row.predicted_relation = relation
                row.confidence = float(confidence)
        if persist_predictions:
            with DatabaseManager() as db:
                for item in serialized:
                    row = (
                        db.db.query(MemoryConflictAnnotation)
                        .filter(
                            MemoryConflictAnnotation.case_id == item["case_id"]
                        )
                        .first()
                    )
                    if row:
                        row.predicted_relation = item["predicted_relation"]
                        row.confidence = item["confidence"]
                db.db.commit()
        return {
            "generated_at": datetime.utcnow().isoformat(),
            "detector": "llm_semantic_nli" if use_llm else "lexical_fallback",
            "metrics": self.compute_metrics(serialized),
            "cases": serialized,
        }

    def annotate(
        self,
        case_id: str,
        *,
        expected_relation: str,
        reviewer_id: str,
    ) -> Dict[str, Any]:
        if expected_relation not in VALID_RELATIONS:
            raise ValueError("标注关系必须是 contradiction、consistent 或 unrelated")
        self.ensure_seed_cases()
        with DatabaseManager() as db:
            row = (
                db.db.query(MemoryConflictAnnotation)
                .filter(MemoryConflictAnnotation.case_id == case_id)
                .first()
            )
            if not row:
                raise LookupError("标注用例不存在")
            row.expected_relation = expected_relation
            row.reviewer_id = reviewer_id
            row.reviewed_at = datetime.utcnow()
            row.source = "human_reviewed"
            db.db.commit()
            db.db.refresh(row)
            return self._serialize(row)

    @staticmethod
    def _serialize(row: MemoryConflictAnnotation) -> Dict[str, Any]:
        return {
            "case_id": row.case_id,
            "left_text": row.left_text,
            "right_text": row.right_text,
            "expected_relation": row.expected_relation,
            "predicted_relation": row.predicted_relation,
            "confidence": row.confidence,
            "source": row.source,
            "reviewer_id": row.reviewer_id,
            "reviewed_at": row.reviewed_at.isoformat() if row.reviewed_at else None,
        }


semantic_conflict_evaluation_service = SemanticConflictEvaluationService()
