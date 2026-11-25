"""Long-conversation compression and user-visible memory conflict detection."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from difflib import SequenceMatcher
from typing import Any, Dict, List

from backend.database import (
    ChatMessage,
    ConversationSummary,
    DatabaseManager,
    MemoryItem,
)


class ConversationSummaryService:
    def refresh(self, session_id: str, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            messages = (
                db.db.query(ChatMessage)
                .filter(
                    ChatMessage.session_id == session_id,
                    ChatMessage.user_id == user_id,
                )
                .order_by(ChatMessage.created_at.asc())
                .all()
            )
            if not messages:
                return {
                    "session_id": session_id,
                    "summary": "",
                    "key_facts": [],
                    "emotion_arc": [],
                    "message_count": 0,
                }

            source = "\n".join(
                (
                    f"{item.id}:{item.created_at.isoformat()}:"
                    f"{item.content}:{item.emotion or ''}:"
                    f"{item.emotion_intensity if item.emotion_intensity is not None else ''}"
                )
                for item in messages
            )
            source_hash = hashlib.sha256(source.encode("utf-8")).hexdigest()
            existing = (
                db.db.query(ConversationSummary)
                .filter(ConversationSummary.session_id == session_id)
                .first()
            )
            if existing and existing.source_hash == source_hash:
                return self._serialize(existing)

            user_messages = [item for item in messages if item.role == "user"]
            emotions = [item.emotion for item in user_messages if item.emotion]
            recent_user_text = [
                item.content.strip()[:220]
                for item in user_messages[-5:]
                if item.content and item.content.strip()
            ]
            dominant_emotions = Counter(emotions).most_common(3)
            summary_parts = [
                f"共 {len(messages)} 条消息，其中用户消息 {len(user_messages)} 条。",
            ]
            if dominant_emotions:
                summary_parts.append(
                    "主要情绪："
                    + "、".join(
                        f"{name}({count}次)" for name, count in dominant_emotions
                    )
                    + "。"
                )
            if recent_user_text:
                summary_parts.append(
                    "最近关注：" + "；".join(recent_user_text) + "。"
                )

            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .order_by(MemoryItem.importance.desc())
                .limit(8)
                .all()
            )
            key_facts = [
                item.summary or item.content[:180]
                for item in memories
                if (item.summary or item.content)
            ]
            emotion_arc = [
                {
                    "emotion": item.emotion,
                    "intensity": item.emotion_intensity,
                    "timestamp": item.created_at.isoformat(),
                }
                for item in user_messages[-12:]
                if item.emotion
            ]

            record = existing or ConversationSummary(session_id=session_id)
            record.user_id = user_id
            record.summary = "\n".join(summary_parts)
            record.key_facts = json.dumps(key_facts, ensure_ascii=False)
            record.emotion_arc = json.dumps(emotion_arc, ensure_ascii=False)
            record.message_count = len(messages)
            record.source_hash = source_hash
            if existing is None:
                db.db.add(record)
            db.db.commit()
            db.db.refresh(record)
            return self._serialize(record)

    def get(self, session_id: str, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            record = (
                db.db.query(ConversationSummary)
                .filter(
                    ConversationSummary.session_id == session_id,
                    ConversationSummary.user_id == user_id,
                )
                .first()
            )
            return self._serialize(record) if record else {}

    @staticmethod
    def find_memory_conflicts(user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .order_by(MemoryItem.created_at.desc())
                .limit(200)
                .all()
            )
        conflicts = []
        for index, left in enumerate(memories):
            left_text = left.summary or left.content or ""
            for right in memories[index + 1 :]:
                if left.memory_type != right.memory_type:
                    continue
                right_text = right.summary or right.content or ""
                if not left_text or not right_text or left_text == right_text:
                    continue
                similarity = SequenceMatcher(None, left_text, right_text).ratio()
                if 0.45 <= similarity < 1.0:
                    conflicts.append(
                        {
                            "type": left.memory_type,
                            "similarity": round(similarity, 3),
                            "newer": {
                                "id": left.memory_id,
                                "summary": left_text[:240],
                                "created_at": left.created_at.isoformat(),
                            },
                            "older": {
                                "id": right.memory_id,
                                "summary": right_text[:240],
                                "created_at": right.created_at.isoformat(),
                            },
                            "suggestion": "请确认哪一条仍然准确，并在记忆中修正或删除。",
                        }
                    )
        return conflicts[:20]

    @staticmethod
    def _serialize(record: ConversationSummary) -> Dict[str, Any]:
        return {
            "session_id": record.session_id,
            "summary": record.summary or "",
            "key_facts": json.loads(record.key_facts or "[]"),
            "emotion_arc": json.loads(record.emotion_arc or "[]"),
            "message_count": record.message_count or 0,
            "updated_at": record.updated_at.isoformat() if record.updated_at else None,
        }


conversation_summary_service = ConversationSummaryService()
