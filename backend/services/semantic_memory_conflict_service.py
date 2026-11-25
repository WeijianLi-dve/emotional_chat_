"""Semantic contradiction detection and review queue for long-term memory."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional

from backend.database import DatabaseManager, MemoryConflict, MemoryItem
from backend.memory_manager import MemoryManager
from backend.modules.llm.harness import try_create_chat_openai


ANTONYM_PAIRS = (
    ("喜欢", "讨厌"),
    ("喜欢", "不喜欢"),
    ("已婚", "单身"),
    ("结婚", "单身"),
    ("有效", "无效"),
    ("同意", "拒绝"),
    ("安全", "危险"),
    ("安全", "有危险"),
    ("想继续", "不想继续"),
    ("愿意继续", "拒绝继续"),
    ("每天坚持", "完全不"),
    ("过敏", "没有不良反应"),
    ("睡眠不足", "睡得很好"),
)
NEGATIONS = ("不", "没", "没有", "不是", "不会", "拒绝", "停止")


# 候选记忆先按类型和文本相似度预筛选，随后交给 LLM 做 NLI。
# LLM 不可用时使用否定词和反义对降级。
# 检测结果只进入审核队列；用户选择处理方式后才可能停用其中一条记忆。
class SemanticMemoryConflictService:
    def __init__(self):
        self.memory_manager = MemoryManager()

    def detect(
        self,
        user_id: str,
        *,
        use_llm: bool = True,
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .order_by(MemoryItem.created_at.desc())
                .limit(120)
                .all()
            )
            memories = [
                item
                for item in memories
                if item.expires_at is None or item.expires_at > now
            ]
            candidates = self._candidates(memories)
            known = {
                tuple(sorted((item.left_memory_id, item.right_memory_id)))
                for item in db.db.query(MemoryConflict)
                .filter(
                    MemoryConflict.user_id == user_id,
                    MemoryConflict.status == "open",
                )
                .all()
            }
        candidates = [
            pair
            for pair in candidates
            if tuple(sorted((pair[0].memory_id, pair[1].memory_id))) not in known
        ][:12]
        if not candidates:
            return {
                "user_id": user_id,
                "pairs_scanned": 0,
                "conflicts_detected": 0,
                "detector": "none",
            }

        judgments = None
        detector = "lexical_fallback"
        llm = try_create_chat_openai(temperature=0.1) if use_llm else None
        if llm is not None:
            judgments = self._llm_judge(candidates, llm)
            if judgments:
                detector = "llm_semantic_nli"
        judgments = judgments or self._fallback_judge(candidates)

        created = []
        with DatabaseManager() as db:
            for index, (left, right) in enumerate(candidates, 1):
                judgment = judgments.get(f"P{index}")
                if not judgment:
                    continue
                relation, confidence, rationale = judgment
                if relation != "contradiction" or confidence < 0.55:
                    continue
                row = MemoryConflict(
                    conflict_id=f"memconf_{uuid.uuid4().hex}",
                    user_id=user_id,
                    left_memory_id=left.memory_id,
                    right_memory_id=right.memory_id,
                    relation=relation,
                    confidence=confidence,
                    rationale=rationale[:800],
                    detected_by=detector,
                    status="open",
                )
                db.db.add(row)
                created.append(row.conflict_id)
            db.db.commit()
        return {
            "user_id": user_id,
            "pairs_scanned": len(candidates),
            "conflicts_detected": len(created),
            "conflict_ids": created,
            "detector": detector,
        }

    def list_conflicts(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(MemoryConflict)
                .filter(
                    MemoryConflict.user_id == user_id,
                    MemoryConflict.status == "open",
                )
                .order_by(MemoryConflict.created_at.desc())
                .limit(50)
                .all()
            )
            memory_ids = {
                value
                for row in rows
                for value in (row.left_memory_id, row.right_memory_id)
            }
            memories = {
                item.memory_id: item
                for item in db.db.query(MemoryItem)
                .filter(MemoryItem.memory_id.in_(memory_ids))
                .all()
            }
            result = []
            for row in rows:
                left = memories.get(row.left_memory_id)
                right = memories.get(row.right_memory_id)
                if not left or not right:
                    continue
                result.append(
                    {
                        "conflict_id": row.conflict_id,
                        "relation": row.relation,
                        "confidence": row.confidence,
                        "rationale": row.rationale,
                        "detected_by": row.detected_by,
                        "left": self._serialize_memory(left),
                        "right": self._serialize_memory(right),
                        "created_at": row.created_at.isoformat()
                        if row.created_at
                        else None,
                    }
                )
            return result

    def resolve(
        self,
        user_id: str,
        conflict_id: str,
        resolution: str,
    ) -> bool:
        if resolution not in {"keep_left", "keep_right", "keep_both"}:
            raise ValueError("无效的冲突处理方式")
        with DatabaseManager() as db:
            conflict = (
                db.db.query(MemoryConflict)
                .filter(
                    MemoryConflict.conflict_id == conflict_id,
                    MemoryConflict.user_id == user_id,
                    MemoryConflict.status == "open",
                )
                .first()
            )
            if not conflict:
                return False
            remove_id = None
            if resolution == "keep_left":
                remove_id = conflict.right_memory_id
            elif resolution == "keep_right":
                remove_id = conflict.left_memory_id
            if remove_id:
                memory = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.memory_id == remove_id,
                        MemoryItem.user_id == user_id,
                    )
                    .first()
                )
                if memory:
                    try:
                        self.memory_manager.delete_memory(user_id, remove_id)
                    except Exception:
                        pass
                    memory.is_active = False
            conflict.status = "resolved"
            conflict.resolution = resolution
            conflict.resolved_at = datetime.utcnow()
            db.db.commit()
            return True

    def classify_pairs(
        self,
        pairs: List[tuple[Any, Any]],
        *,
        use_llm: bool = True,
    ) -> Dict[str, tuple]:
        """Classify arbitrary text pairs with the same detector used in production.

        The evaluation dataset calls this method so benchmark results measure the
        real fallback/NLI behavior instead of a separate mock implementation.
        """
        if not pairs:
            return {}
        judgments = None
        llm = try_create_chat_openai(temperature=0.1) if use_llm else None
        if llm is not None:
            judgments = self._llm_judge(pairs, llm)
        return judgments or self._fallback_judge(pairs)

    @staticmethod
    def _candidates(memories: List[MemoryItem]):
        candidates = []
        for index, left in enumerate(memories):
            left_text = left.summary or left.content or ""
            for right in memories[index + 1 :]:
                if left.memory_type != right.memory_type:
                    continue
                right_text = right.summary or right.content or ""
                if not left_text or not right_text or left_text == right_text:
                    continue
                similarity = SequenceMatcher(None, left_text, right_text).ratio()
                if similarity >= 0.28:
                    candidates.append((left, right))
        return candidates

    @staticmethod
    def _llm_judge(candidates, llm) -> Optional[Dict[str, tuple]]:
        pair_text = "\n".join(
            f"P{index}. 记忆A：{left.summary or left.content}\n"
            f"   记忆B：{right.summary or right.content}"
            for index, (left, right) in enumerate(candidates, 1)
        )
        prompt = (
            "判断每对长期记忆是 contradiction（语义矛盾）、consistent（一致）"
            "还是 unrelated（无关）。只报告事实矛盾，不把补充信息当矛盾。\n"
            f"{pair_text}\n"
            "只返回 JSON 数组："
            '[{"pair_id":"P1","relation":"contradiction|consistent|unrelated",'
            '"confidence":0.0,"rationale":"..."}]'
        )
        try:
            result = llm.invoke(
                [
                    ("system", "你是长期记忆一致性审核器。"),
                    ("user", prompt),
                ]
            )
            text = str(getattr(result, "content", result) or "")
            start = text.find("[")
            end = text.rfind("]") + 1
            parsed = json.loads(text[start:end])
            output = {}
            for item in parsed:
                relation = str(item.get("relation", "unrelated")).lower()
                if relation not in {"contradiction", "consistent", "unrelated"}:
                    relation = "unrelated"
                output[str(item.get("pair_id"))] = (
                    relation,
                    max(0.0, min(float(item.get("confidence", 0)), 1.0)),
                    str(item.get("rationale", ""))[:500],
                )
            return output
        except Exception:
            return None

    @staticmethod
    def _fallback_judge(candidates) -> Dict[str, tuple]:
        result = {}
        for index, (left, right) in enumerate(candidates, 1):
            left_text = left.summary or left.content or ""
            right_text = right.summary or right.content or ""
            similarity = SequenceMatcher(None, left_text, right_text).ratio()
            left_negative = any(token in left_text for token in NEGATIONS)
            right_negative = any(token in right_text for token in NEGATIONS)
            antonym = any(
                (first in left_text and second in right_text)
                or (second in left_text and first in right_text)
                for first, second in ANTONYM_PAIRS
            )
            contradiction = antonym or (
                left_negative != right_negative and similarity >= 0.55
            )
            result[f"P{index}"] = (
                "contradiction" if contradiction else "consistent",
                0.72 if contradiction else 0.45,
                "检测到否定或反义表述冲突"
                if contradiction
                else "未检测到明确语义矛盾",
            )
        return result

    @staticmethod
    def _serialize_memory(item: MemoryItem):
        return {
            "memory_id": item.memory_id,
            "summary": item.summary or item.content or "",
            "memory_type": item.memory_type,
            "sensitivity": item.sensitivity or "normal",
            "user_confirmed": bool(item.user_confirmed),
            "created_at": item.created_at.isoformat() if item.created_at else None,
        }


semantic_memory_conflict_service = SemanticMemoryConflictService()
