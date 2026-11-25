"""Background maintenance for memory expiry, conflicts, and importance decay."""

from __future__ import annotations

import re
import math
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.database import (
    DatabaseManager,
    MemoryItem,
    UserFeedback,
    UserMemoryPolicy,
)
from backend.memory_manager import MemoryManager
from backend.services.semantic_memory_conflict_service import (
    semantic_memory_conflict_service,
)


# 后台维护只执行低风险、可解释操作：
# - 过期记忆：删除向量并失效关系记录。
# - 重复记忆：仅自动合并完全重复或高比例包含的非敏感项。
# - 重要度衰减：综合近期性、访问频率、情绪强度、用户反馈和敏感等级。
# - 事实矛盾写入 MemoryConflict，等待用户审核，不自动覆盖。
class MemoryMaintenanceService:
    DECAY_SPEED_FACTORS = {
        "slow": 0.7,
        "standard": 1.0,
        "fast": 1.4,
    }

    def __init__(self):
        self.memory_manager = MemoryManager()
        self.last_report: Dict[str, Any] = {}

    def run(self, user_id: Optional[str] = None, dry_run: bool = False) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            query = db.db.query(MemoryItem).filter(MemoryItem.is_active == True)
            if user_id:
                query = query.filter(MemoryItem.user_id == user_id)
            memories = query.order_by(MemoryItem.created_at.asc()).limit(5000).all()
            user_ids = sorted({item.user_id for item in memories if item.user_id})
            policies = {
                row.user_id: row
                for row in db.db.query(UserMemoryPolicy)
                .filter(UserMemoryPolicy.user_id.in_(user_ids))
                .all()
            }
            policy_summaries = {
                target_user_id: {
                    "decay_speed": (
                        policies[target_user_id].decay_speed
                        if target_user_id in policies
                        else "standard"
                    ),
                    "normal_retention_days": (
                        int(policies[target_user_id].normal_retention_days or 365)
                        if target_user_id in policies
                        else 365
                    ),
                    "sensitive_retention_days": (
                        int(policies[target_user_id].sensitive_retention_days or 30)
                        if target_user_id in policies
                        else 30
                    ),
                }
                for target_user_id in user_ids
            }
            feedback_rows = (
                db.db.query(UserFeedback)
                .filter(UserFeedback.user_id.in_(user_ids))
                .all()
                if user_ids
                else []
            )
            feedback_by_message: Dict[tuple[str, int], List[UserFeedback]] = {}
            for feedback in feedback_rows:
                if feedback.message_id is None:
                    continue
                feedback_by_message.setdefault(
                    (feedback.user_id, int(feedback.message_id)),
                    [],
                ).append(feedback)

            expired = [
                item for item in memories
                if item.expires_at is not None and item.expires_at <= now
            ]
            by_user_type: Dict[tuple[str, str], List[MemoryItem]] = {}
            for item in memories:
                if item in expired:
                    continue
                key = (item.user_id, item.memory_type or "other")
                by_user_type.setdefault(key, []).append(item)

            merges = []
            merge_ids = set()
            for items in by_user_type.values():
                for index, left in enumerate(items):
                    if left.memory_id in merge_ids:
                        continue
                    left_text = self._normalize(left.summary or left.content or "")
                    if not left_text:
                        continue
                    for right in items[index + 1 :]:
                        if right.memory_id in merge_ids:
                            continue
                        if (
                            left.sensitivity == "sensitive"
                            or right.sensitivity == "sensitive"
                        ):
                            continue
                        right_text = self._normalize(right.summary or right.content or "")
                        if not right_text:
                            continue
                        if self._safe_duplicate(left_text, right_text):
                            keep = max(
                                (left, right),
                                key=lambda item: (
                                    float(item.importance or 0),
                                    item.created_at or datetime.min,
                                ),
                            )
                            drop = right if keep is left else left
                            merges.append(
                                {
                                    "user_id": keep.user_id,
                                    "kept_id": keep.memory_id,
                                    "merged_id": drop.memory_id,
                                }
                            )
                            merge_ids.add(drop.memory_id)
                            if keep is left:
                                break

            decays = []
            for item in memories:
                if item.memory_id in merge_ids or item in expired:
                    continue
                age_days = max(0, (now - item.created_at).days) if item.created_at else 0
                if age_days < 30:
                    continue
                old_importance = float(item.importance or 0.5)
                periods = age_days / 30
                recency_days = (
                    max(0, (now - item.last_accessed).days)
                    if item.last_accessed
                    else age_days
                )
                components = self._joint_signal_components(
                    item,
                    recency_days=recency_days,
                    feedback_items=feedback_by_message.get(
                        (item.user_id, int(item.source_message_id)),
                        [],
                    )
                    if item.source_message_id is not None
                    else [],
                )
                policy = policies.get(item.user_id)
                decay_speed = (
                    policy.decay_speed
                    if policy and policy.decay_speed in self.DECAY_SPEED_FACTORS
                    else "standard"
                )
                policy_factor = self.DECAY_SPEED_FACTORS[decay_speed]
                resistance = 0.45 + (1.0 - components["joint_score"]) * 0.9
                confirmation_weight = 0.75 if item.user_confirmed else 1.0
                sensitivity_weight = 0.35 if item.sensitivity == "sensitive" else 1.0
                effective_periods = (
                    periods
                    * policy_factor
                    * resistance
                    * confirmation_weight
                    * sensitivity_weight
                )
                factor = 0.97 ** max(0.05, effective_periods)
                new_importance = round(max(0.05, old_importance * factor), 4)
                if old_importance - new_importance >= 0.005:
                    decays.append(
                        {
                            "user_id": item.user_id,
                            "memory_id": item.memory_id,
                            "old": old_importance,
                            "new": new_importance,
                            "access_count": int(item.access_count or 0),
                            "user_confirmed": bool(item.user_confirmed),
                            "sensitivity": item.sensitivity or "normal",
                            "joint_score": components["joint_score"],
                            "components": components,
                            "decay_speed": decay_speed,
                            "policy_factor": policy_factor,
                            "weights": {
                                "resistance": round(resistance, 3),
                                "confirmation": confirmation_weight,
                                "sensitivity": sensitivity_weight,
                            },
                        }
                    )

            if not dry_run:
                for item in expired:
                    try:
                        self.memory_manager.delete_memory(item.user_id, item.memory_id)
                    except Exception:
                        pass
                    item.is_active = False
                for merge in merges:
                    item = (
                        db.db.query(MemoryItem)
                        .filter(MemoryItem.memory_id == merge["merged_id"])
                        .first()
                    )
                    if not item:
                        continue
                    try:
                        self.memory_manager.delete_memory(item.user_id, item.memory_id)
                    except Exception:
                        pass
                    item.is_active = False
                for decay in decays:
                    item = (
                        db.db.query(MemoryItem)
                        .filter(MemoryItem.memory_id == decay["memory_id"])
                        .first()
                    )
                    if not item:
                        continue
                    item.importance = decay["new"]
                    try:
                        self.memory_manager.update_memory_importance(
                            item.memory_id,
                            decay["new"],
                        )
                    except Exception:
                        pass
                db.db.commit()

        semantic_reports = []
        for target_user_id in user_ids[:50]:
            try:
                semantic_reports.append(
                    semantic_memory_conflict_service.detect(
                        target_user_id,
                        use_llm=True,
                    )
                )
            except Exception:
                continue

        report = {
            "generated_at": now.isoformat(),
            "dry_run": dry_run,
            "user_id": user_id,
            "scanned": len(memories),
            "expired_vectors_removed": len(expired),
            "duplicates_merged": len(merges),
            "importance_decayed": len(decays),
            "semantic_conflicts_detected": sum(
                item.get("conflicts_detected", 0) for item in semantic_reports
            ),
            "semantic_reports": semantic_reports[:20],
            "user_policies": {
                target_user_id: policy_summaries[target_user_id]
                for target_user_id in user_ids[:100]
            },
            "merge_details": merges[:40],
            "decay_details": decays[:80],
        }
        self.last_report = report
        return report

    @staticmethod
    def _normalize(value: str) -> str:
        return re.sub(r"[\W_]+", "", value or "").lower()

    @staticmethod
    def _safe_duplicate(left: str, right: str) -> bool:
        if left == right:
            return True
        shorter, longer = sorted((left, right), key=len)
        return (
            len(shorter) >= 8
            and shorter in longer
            and len(shorter) / max(1, len(longer)) >= 0.85
        )

    @staticmethod
    def _joint_signal_components(
        item: MemoryItem,
        *,
        recency_days: int,
        feedback_items: List[UserFeedback],
    ) -> Dict[str, Any]:
        """Build an explainable 0-1 score that slows decay for valuable memories."""
        access_score = min(
            1.0,
            math.log1p(max(0, int(item.access_count or 0))) / math.log1p(10),
        )
        recency_score = math.exp(-max(0, recency_days) / 120)
        emotion_score = min(
            1.0,
            max(0.0, float(item.emotion_intensity or 0)) / 10,
        )
        feedback_scores = []
        for feedback in feedback_items[:20]:
            rating = (
                max(0.0, min(1.0, (float(feedback.rating) - 1) / 4))
                if feedback.rating is not None
                else 0.5
            )
            type_score = {
                "helpful": 1.0,
                "irrelevant": 0.0,
                "lack_empathy": 0.1,
                "overstepping": 0.1,
            }.get(feedback.feedback_type, 0.5)
            feedback_scores.append((rating + type_score) / 2)
        feedback_score = (
            sum(feedback_scores) / len(feedback_scores)
            if feedback_scores
            else 0.5
        )
        confirmation_score = 1.0 if item.user_confirmed else 0.35
        joint_score = (
            access_score * 0.28
            + recency_score * 0.24
            + emotion_score * 0.16
            + feedback_score * 0.20
            + confirmation_score * 0.12
        )
        return {
            "access": round(access_score, 3),
            "recency": round(recency_score, 3),
            "emotion_intensity": round(emotion_score, 3),
            "user_feedback": round(feedback_score, 3),
            "confirmation": round(confirmation_score, 3),
            "recency_days": recency_days,
            "feedback_samples": len(feedback_items),
            "joint_score": round(min(1.0, max(0.0, joint_score)), 3),
        }


memory_maintenance_service = MemoryMaintenanceService()
