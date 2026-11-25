"""Build a user-scoped, explainable knowledge graph from long-term memories."""

from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.database import DatabaseManager, MemoryConflict, MemoryItem
from backend.utils.datetime_utils import utc_isoformat


NODE_KIND_BY_MEMORY_TYPE = {
    "relationship": "person",
    "event": "event",
    "preference": "preference",
    "commitment": "goal",
    "goal": "goal",
    "concern": "emotion",
}


class MemoryKnowledgeGraphService:
    """Return memory nodes and evidence edges without exposing other users."""

    def build(
        self,
        user_id: str,
        *,
        scope: str = "all",
        context_query: str = "",
        memory_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            memory_query = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .order_by(MemoryItem.created_at.desc())
            )
            if scope == "recent_7d":
                memory_query = memory_query.filter(
                    MemoryItem.created_at >= now - timedelta(days=7)
                )
            elif scope == "related":
                ids = list(dict.fromkeys(memory_ids or []))
                memory_query = (
                    memory_query.filter(MemoryItem.memory_id.in_(ids))
                    if ids
                    else memory_query.filter(MemoryItem.id == -1)
                )
            memories = memory_query.limit(300).all()
            conflicts = (
                db.db.query(MemoryConflict)
                .filter(MemoryConflict.user_id == user_id)
                .order_by(MemoryConflict.created_at.desc())
                .limit(100)
                .all()
            )

        conflict_by_memory: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for conflict in conflicts:
            item = {
                "conflict_id": conflict.conflict_id,
                "status": conflict.status,
                "relation": conflict.relation,
                "confidence": conflict.confidence,
                "rationale": conflict.rationale,
            }
            conflict_by_memory[conflict.left_memory_id].append(item)
            conflict_by_memory[conflict.right_memory_id].append(item)

        nodes = [
            self._node(item, now, conflict_by_memory.get(item.memory_id, []))
            for item in memories
        ]
        node_by_id = {node["id"]: node for node in nodes}
        edges = []
        edge_keys = set()

        def add_edge(source, target, relation, label, weight=0.5):
            if source == target:
                return
            key = tuple(sorted((source, target))) + (relation,)
            if key in edge_keys:
                return
            edge_keys.add(key)
            edges.append(
                {
                    "id": f"edge_{len(edges) + 1}",
                    "source": source,
                    "target": target,
                    "relation": relation,
                    "label": label,
                    "weight": round(float(weight), 3),
                }
            )

        by_type: Dict[str, List[str]] = defaultdict(list)
        by_session: Dict[str, List[str]] = defaultdict(list)
        for item, node in zip(memories, nodes):
            by_type[item.memory_type or "other"].append(item.memory_id)
            if item.session_id:
                by_session[item.session_id].append(item.memory_id)

        for ids in by_type.values():
            for target in ids[1:8]:
                add_edge(ids[0], target, "same_type", "同类记忆", 0.45)
        for ids in by_session.values():
            for target in ids[1:8]:
                add_edge(ids[0], target, "same_source", "同一会话来源", 0.75)

        for conflict in conflicts:
            if (
                conflict.left_memory_id in node_by_id
                and conflict.right_memory_id in node_by_id
            ):
                add_edge(
                    conflict.left_memory_id,
                    conflict.right_memory_id,
                    "conflict",
                    "潜在矛盾",
                    max(0.55, float(conflict.confidence or 0)),
                )

        token_map = {
            node["id"]: set(self._keywords(node["summary"]))
            for node in nodes
        }
        related_pairs = 0
        for index, left in enumerate(nodes):
            left_tokens = token_map[left["id"]]
            if not left_tokens:
                continue
            for right in nodes[index + 1 :]:
                if related_pairs >= 120:
                    break
                right_tokens = token_map[right["id"]]
                if not right_tokens:
                    continue
                overlap = len(left_tokens & right_tokens)
                score = overlap / max(1, len(left_tokens | right_tokens))
                if overlap >= 2 and score >= 0.3:
                    add_edge(
                        left["id"],
                        right["id"],
                        "related",
                        "语义相关",
                        score,
                    )
                    related_pairs += 1

        type_counts = defaultdict(int)
        for node in nodes:
            type_counts[node["kind"]] += 1
        return {
            "user_id": user_id,
            "generated_at": utc_isoformat(now),
            "scope": scope,
            "scope_label": {
                "all": "全部记忆",
                "related": "与当前话题相关",
                "recent_7d": "最近 7 天",
            }.get(scope, "全部记忆"),
            "context_query": context_query,
            "nodes": nodes,
            "edges": edges[:260],
            "summary": {
                "nodes": len(nodes),
                "edges": len(edges[:260]),
                "conflicts": sum(
                    1 for node in nodes if node["conflicts"]
                ),
                "by_kind": dict(type_counts),
            },
            "privacy_note": (
                "知识图谱只使用当前用户的长期记忆；敏感且未确认的记忆仍遵守检索限制。"
            ),
        }

    @staticmethod
    def _node(item: MemoryItem, now: datetime, conflicts: List[Dict[str, Any]]):
        kind = NODE_KIND_BY_MEMORY_TYPE.get(item.memory_type or "", "event")
        expires_at = item.expires_at
        validity = (
            "expired"
            if expires_at and expires_at <= now
            else "expiring"
            if expires_at and (expires_at - now).days <= 7
            else "valid"
        )
        summary = item.summary or item.content or "无内容"
        if kind == "person":
            label = MemoryKnowledgeGraphService._person_label(summary)
        else:
            label = summary[:36]
        return {
            "id": item.memory_id,
            "label": label,
            "summary": summary,
            "kind": kind,
            "memory_type": item.memory_type or "other",
            "emotion": item.emotion,
            "emotion_intensity": item.emotion_intensity,
            "importance": round(float(item.importance or 0), 3),
            "access_count": int(item.access_count or 0),
            "user_confirmed": bool(item.user_confirmed),
            "sensitivity": item.sensitivity or "normal",
            "source": {
                "session_id": item.session_id,
                "message_id": item.source_message_id,
            },
            "created_at": utc_isoformat(item.created_at),
            "last_accessed": utc_isoformat(item.last_accessed),
            "expires_at": utc_isoformat(expires_at),
            "validity": validity,
            "conflicts": conflicts,
        }

    @staticmethod
    def _person_label(text: str) -> str:
        match = re.search(
            r"(前女友|女友|男朋友|伴侣|母亲|父亲|妈妈|爸爸|朋友|家人|同事|孩子)",
            text,
        )
        return match.group(1) if match else "重要关系"

    @staticmethod
    def _keywords(text: str) -> List[str]:
        chinese = re.findall(r"[\u4e00-\u9fff]{2,6}", text or "")
        latin = re.findall(r"[A-Za-z0-9_]{2,}", text or "")
        return [item.lower() for item in chinese + latin][:30]


memory_knowledge_graph_service = MemoryKnowledgeGraphService()
