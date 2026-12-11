#!/usr/bin/env python3
"""
记忆服务层
处理所有与记忆相关的业务逻辑
"""

from typing import Dict, List, Optional, Any
from backend.memory_manager import MemoryManager
from backend.memory_extractor import MemoryExtractor
from backend.database import (
    ChatMessage,
    DatabaseManager,
    MemoryItem,
    UserMemoryPolicy,
)
from backend.utils.temporal_resolver import memory_temporal_note
from backend.utils.datetime_utils import utc_isoformat
from backend.logging_config import get_logger
from datetime import datetime, timedelta
import json
import re

from sqlalchemy import func, or_

logger = get_logger(__name__)

# 记忆数据有两份表示：
# - 关系库 MemoryItem 是权威数据，负责所有权、过期、确认和审计。
# - Chroma 是语义检索索引，不能作为权限边界。
# 因此删除和确认必须先查关系库；向量不存在时仍应允许关系记录失效。
class MemoryService:
    """记忆服务 - 统一的记忆管理接口"""

    DEFAULT_POLICY = {
        "decay_speed": "standard",
        "normal_retention_days": 365,
        "sensitive_retention_days": 30,
    }
    
    def __init__(self):
        """初始化记忆服务"""
        self.memory_manager = MemoryManager()
        self.extractor = MemoryExtractor()
    
    async def process_and_store_memories(
        self, 
        session_id: str, 
        user_id: str,
        user_message: str,
        bot_response: str,
        emotion: Optional[str] = None,
        emotion_intensity: Optional[float] = None
    ) -> List[Dict[str, Any]]:
        """
        处理对话并存储记忆
        
        Args:
            session_id: 会话ID
            user_id: 用户ID
            user_message: 用户消息
            bot_response: 机器人回复
            emotion: 情绪
            emotion_intensity: 情绪强度
            
        Returns:
            存储的记忆列表
        """
        from backend.services.privacy_service import privacy_service

        if not privacy_service.can_process_long_term_memories(user_id):
            return []

        # 处理对话，提取并存储记忆
        memories = self.memory_manager.process_conversation(
            session_id=session_id,
            user_id=user_id,
            user_message=user_message,
            bot_response=bot_response,
            emotion=emotion,
            emotion_intensity=emotion_intensity
        )
        
        # 同步到关系数据库
        if memories:
            synced_ids = self._sync_memories_to_db(memories)
            # Chroma is an index, not the source of truth. Remove entries whose
            # relational write failed so they cannot leak into later retrievals.
            for memory in memories:
                memory_id = memory.get("id")
                if memory_id and memory_id not in synced_ids:
                    self.memory_manager.delete_memory(user_id, memory_id)
            memories = [m for m in memories if m.get("id") in synced_ids]
        
        return memories
    
    def _sync_memories_to_db(self, memories: List[Dict[str, Any]]) -> set[str]:
        """将记忆同步到关系数据库，返回已确认持久化的 ID。"""
        synced_ids: set[str] = set()
        try:
            with DatabaseManager() as db:
                policy_cache = {}
                for memory in memories:
                    # 检查是否已存在
                    existing = db.db.query(MemoryItem).filter(
                        MemoryItem.memory_id == memory.get("id")
                    ).first()
                    
                    if not existing:
                        sensitivity = self._detect_sensitivity(
                            f"{memory.get('summary', '')} {memory.get('content', '')}"
                        )
                        owner_id = memory.get("user_id")
                        if owner_id not in policy_cache:
                            policy_cache[owner_id] = self._get_policy_from_session(
                                db.db,
                                owner_id,
                            )
                        policy = policy_cache[owner_id]
                        retention_days = (
                            policy.sensitive_retention_days
                            if sensitivity == "sensitive"
                            else policy.normal_retention_days
                        )
                        source_message = (
                            db.db.query(ChatMessage)
                            .filter(
                                ChatMessage.session_id == memory.get("session_id"),
                                ChatMessage.user_id == memory.get("user_id"),
                                ChatMessage.role == "user",
                            )
                            .order_by(ChatMessage.created_at.desc())
                            .first()
                        )
                        # 创建新记忆条目
                        memory_item = MemoryItem(
                            memory_id=memory.get("id"),
                            user_id=memory.get("user_id"),
                            session_id=memory.get("session_id"),
                            content=memory.get("content", ""),
                            summary=memory.get("summary", ""),
                            memory_type=memory.get("type", "other"),
                            emotion=memory.get("emotion"),
                            emotion_intensity=memory.get("intensity"),
                            importance=memory.get("importance", 0.5),
                            extraction_method=memory.get("extraction_method", "unknown"),
                            keywords=json.dumps([], ensure_ascii=False),
                            source_message_id=source_message.id if source_message else None,
                            user_confirmed=sensitivity == "normal",
                            sensitivity=sensitivity,
                            expires_at=datetime.utcnow()
                            + timedelta(days=max(1, int(retention_days))),
                        )
                        db.db.add(memory_item)
                    if memory.get("id"):
                        synced_ids.add(memory["id"])
                
                db.db.commit()
        except Exception as e:
            logger.warning("同步记忆到数据库失败: %s", e)
            return set()
        return synced_ids

    async def get_memory_policy(self, user_id: str) -> Dict[str, Any]:
        """Return the effective per-user retention and decay policy."""
        with DatabaseManager() as db:
            policy = self._get_policy_from_session(db.db, user_id)
            return self._serialize_policy(policy)

    async def update_memory_policy(
        self,
        user_id: str,
        *,
        decay_speed: str,
        normal_retention_days: int,
        sensitive_retention_days: int,
    ) -> Dict[str, Any]:
        """Upsert a bounded policy so one user cannot create unbounded retention."""
        if decay_speed not in {"slow", "standard", "fast"}:
            raise ValueError("衰减速度必须是 slow、standard 或 fast")
        if not 7 <= int(normal_retention_days) <= 3650:
            raise ValueError("普通记忆保留期必须在 7-3650 天之间")
        if not 1 <= int(sensitive_retention_days) <= 365:
            raise ValueError("敏感记忆保留期必须在 1-365 天之间")
        if int(sensitive_retention_days) > int(normal_retention_days):
            raise ValueError("敏感记忆保留期不能长于普通记忆")
        with DatabaseManager() as db:
            policy = (
                db.db.query(UserMemoryPolicy)
                .filter(UserMemoryPolicy.user_id == user_id)
                .first()
            )
            if not policy:
                policy = UserMemoryPolicy(user_id=user_id)
                db.db.add(policy)
            policy.decay_speed = decay_speed
            policy.normal_retention_days = int(normal_retention_days)
            policy.sensitive_retention_days = int(sensitive_retention_days)
            policy.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(policy)
            return self._serialize_policy(policy)

    @classmethod
    def _get_policy_from_session(cls, db, user_id: str) -> UserMemoryPolicy:
        policy = (
            db.query(UserMemoryPolicy)
            .filter(UserMemoryPolicy.user_id == user_id)
            .first()
        )
        if policy:
            return policy
        return UserMemoryPolicy(
            user_id=user_id,
            decay_speed=cls.DEFAULT_POLICY["decay_speed"],
            normal_retention_days=cls.DEFAULT_POLICY["normal_retention_days"],
            sensitive_retention_days=cls.DEFAULT_POLICY["sensitive_retention_days"],
        )

    @classmethod
    def _serialize_policy(cls, policy: UserMemoryPolicy) -> Dict[str, Any]:
        return {
            "user_id": policy.user_id,
            "decay_speed": policy.decay_speed
            or cls.DEFAULT_POLICY["decay_speed"],
            "normal_retention_days": int(
                policy.normal_retention_days
                or cls.DEFAULT_POLICY["normal_retention_days"]
            ),
            "sensitive_retention_days": int(
                policy.sensitive_retention_days
                or cls.DEFAULT_POLICY["sensitive_retention_days"]
            ),
            "updated_at": utc_isoformat(policy.updated_at),
            "is_default": policy.id is None,
        }

    @staticmethod
    def _detect_sensitivity(text: str) -> str:
        patterns = (
            r"身份证|银行卡|密码|住址|家庭暴力|虐待|性侵|疾病诊断|病历|"
            r"自残|自杀|药物|债务|裸照|隐私"
        )
        return "sensitive" if re.search(patterns, text or "", re.IGNORECASE) else "normal"
    
    async def retrieve_memories(
        self,
        user_id: str,
        query: str,
        n_results: int = 3,
        days_limit: int = 7
    ) -> List[Dict[str, Any]]:
        """
        检索相关记忆
        
        Args:
            user_id: 用户ID
            query: 查询文本
            n_results: 返回数量
            days_limit: 时间限制（天数）
            
        Returns:
            相关记忆列表
        """
        from backend.services.privacy_service import privacy_service

        if not privacy_service.can_process_long_term_memories(user_id):
            return []

        memories = self.memory_manager.retrieve_memories(
            user_id=user_id,
            query=query,
            n_results=n_results,
            days_limit=days_limit
        )
        
        # 更新访问统计
        if memories:
            self._update_access_stats(memories)
        
        return self._filter_retrievable_memories(user_id, memories)

    @staticmethod
    def _filter_retrievable_memories(
        user_id: str,
        memories: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        ids = [item.get("id") for item in memories if item.get("id")]
        if not ids:
            return []
        now = datetime.utcnow()
        with DatabaseManager() as db:
            rows = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.memory_id.in_(ids),
                    MemoryItem.is_active == True,
                )
                .all()
            )
            allowed = {
                row.memory_id: row
                for row in rows
                if (row.expires_at is None or row.expires_at > now)
                and (
                    row.sensitivity != "sensitive"
                    or bool(row.user_confirmed)
                )
            }
        enriched = []
        for item in memories:
            row = allowed.get(item.get("id"))
            if row is None:
                continue
            enriched.append(
                {
                    **item,
                    "summary": row.summary or item.get("content", ""),
                    "content": row.content or item.get("content", ""),
                    "type": row.memory_type or item.get("type", "other"),
                    "emotion": row.emotion or item.get("emotion"),
                    "intensity": row.emotion_intensity
                    if row.emotion_intensity is not None
                    else item.get("intensity"),
                    "importance": row.importance,
                    "timestamp": utc_isoformat(row.created_at),
                    "created_at": utc_isoformat(row.created_at),
                    "session_id": row.session_id,
                    "source_message_id": row.source_message_id,
                }
            )
        return enriched
    
    def _update_access_stats(self, memories: List[Dict[str, Any]]):
        """更新记忆的访问统计"""
        try:
            with DatabaseManager() as db:
                for memory in memories:
                    memory_id = memory.get("id")
                    memory_item = db.db.query(MemoryItem).filter(
                        MemoryItem.memory_id == memory_id
                    ).first()
                    
                    if memory_item:
                        memory_item.access_count += 1
                        memory_item.last_accessed = datetime.utcnow()
                
                db.db.commit()
        except Exception as e:
            logger.warning("更新访问统计失败: %s", e)
    
    async def get_emotion_trend(self, user_id: str, days: int = 7) -> Dict[str, Any]:
        """
        获取用户情绪趋势
        
        Args:
            user_id: 用户ID
            days: 统计天数
            
        Returns:
            情绪趋势数据
        """
        return self.memory_manager.get_user_emotion_trend(user_id, days)
    
    async def get_important_memories(self, user_id: str, limit: int = 5) -> List[Dict[str, Any]]:
        """
        获取用户最重要的记忆
        
        Args:
            user_id: 用户ID
            limit: 返回数量
            
        Returns:
            重要记忆列表
        """
        return self.memory_manager.get_important_memories(user_id, limit)
    
    async def delete_memory(self, user_id: str, memory_id: str) -> bool:
        """
        删除指定记忆
        
        Args:
            user_id: 用户ID
            memory_id: 记忆ID
            
        Returns:
            是否删除成功
        """
        # The relational row is authoritative and also proves ownership. Never
        # delete from the vector index before this check succeeds.
        try:
            with DatabaseManager() as db:
                memory_item = db.db.query(MemoryItem).filter(
                    MemoryItem.memory_id == memory_id,
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                ).first()
                if not memory_item:
                    return False

                try:
                    self.memory_manager.delete_memory(user_id, memory_id)
                except Exception:
                    # The relational row remains authoritative; marking it inactive
                    # prevents retrieval even if an orphan vector cannot be removed.
                    pass
                memory_item.is_active = False
                db.db.commit()
                return True
        except Exception as e:
            logger.warning("删除记忆失败: %s", e)
            return False

    async def update_memory_importance(
        self, user_id: str, memory_id: str, new_importance: float
    ) -> bool:
        """Update importance in both the authoritative row and vector index."""
        if not 0.0 <= new_importance <= 1.0:
            raise ValueError("new_importance must be between 0 and 1")

        try:
            with DatabaseManager() as db:
                memory_item = db.db.query(MemoryItem).filter(
                    MemoryItem.memory_id == memory_id,
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                ).first()
                if not memory_item:
                    return False

                old_importance = memory_item.importance
                memory_item.importance = new_importance
                db.db.flush()
                if not self.memory_manager.update_memory_importance(memory_id, new_importance):
                    memory_item.importance = old_importance
                    db.db.rollback()
                    return False
                db.db.commit()
                return True
        except Exception as e:
            logger.warning("更新记忆重要性失败: %s", e)
            return False

    async def update_memory_content(
        self,
        user_id: str,
        memory_id: str,
        content: str,
        summary: Optional[str] = None,
    ) -> bool:
        """Update memory text in both the relational row and vector index."""
        content = content.strip()
        if not content:
            raise ValueError("记忆内容不能为空")
        try:
            with DatabaseManager() as db:
                memory_item = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.memory_id == memory_id,
                        MemoryItem.user_id == user_id,
                        MemoryItem.is_active == True,
                    )
                    .first()
                )
                if not memory_item:
                    return False

                previous_content = memory_item.content
                previous_summary = memory_item.summary
                memory_item.content = content
                if summary is not None:
                    memory_item.summary = summary.strip()
                db.db.flush()
                updated = self.memory_manager.update_memory_content(
                    user_id,
                    memory_id,
                    content,
                    summary=memory_item.summary,
                )
                if not updated:
                    memory_item.content = previous_content
                    memory_item.summary = previous_summary
                    db.db.rollback()
                    return False
                db.db.commit()
                return True
        except Exception as e:
            logger.warning("更新记忆内容失败: %s", e)
            return False

    async def delete_all_memories(self, user_id: str) -> int:
        """Delete all active memories for one user."""
        try:
            with DatabaseManager() as db:
                items = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.user_id == user_id,
                        MemoryItem.is_active == True,
                    )
                    .all()
                )
                for item in items:
                    item.is_active = False
                db.db.flush()
                deleted_count = self.memory_manager.delete_all_memories(user_id)
                db.db.commit()
                if items and deleted_count == 0:
                    logger.warning(
                        "关系记忆已清空，但向量索引未返回删除数量；等待维护任务清理"
                    )
                return len(items)
        except Exception as e:
            logger.warning("清空用户记忆失败: %s", e)
            return 0
    
    async def get_user_memories_list(
        self,
        user_id: str,
        memory_type: Optional[str] = None,
        limit: int = 50
    ) -> List[Dict[str, Any]]:
        """
        获取用户记忆列表（用于管理界面）
        
        Args:
            user_id: 用户ID
            memory_type: 记忆类型过滤
            limit: 返回数量
            
        Returns:
            记忆列表
        """
        try:
            with DatabaseManager() as db:
                query = db.db.query(MemoryItem).filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True
                )
                
                if memory_type:
                    query = query.filter(MemoryItem.memory_type == memory_type)
                
                memories = query.order_by(
                    MemoryItem.importance.desc(),
                    MemoryItem.created_at.desc()
                ).limit(limit).all()
                
                return [
                    {
                        "id": m.memory_id,
                        "type": m.memory_type,
                        "summary": m.summary,
                        "content": m.content,
                        "emotion": m.emotion,
                        "intensity": m.emotion_intensity,
                        "importance": m.importance,
                        "access_count": m.access_count,
                        "created_at": utc_isoformat(m.created_at),
                        "temporal_note": memory_temporal_note(
                            " ".join(
                                filter(
                                    None,
                                    [m.summary or "", m.content or ""],
                                )
                            ),
                            utc_isoformat(m.created_at),
                        ),
                        "last_accessed": utc_isoformat(m.last_accessed),
                "source_message_id": m.source_message_id,
                "user_confirmed": bool(m.user_confirmed),
                "sensitivity": m.sensitivity or "normal",
                "expires_at": utc_isoformat(m.expires_at),
                "is_expired": bool(m.expires_at and m.expires_at <= datetime.utcnow()),
                    }
                    for m in memories
                ]
        except Exception as e:
            logger.warning("获取记忆列表失败: %s", e)
            return []

    async def get_user_memories_page(
        self,
        user_id: str,
        memory_type: Optional[str] = None,
        query: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> Dict[str, Any]:
        """Return a bounded, user-owned memory page for management UIs."""
        try:
            with DatabaseManager() as db:
                base = db.db.query(MemoryItem).filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                normalized_query = str(query or "").strip()
                if normalized_query:
                    pattern = f"%{normalized_query}%"
                    base = base.filter(
                        or_(
                            MemoryItem.content.ilike(pattern),
                            MemoryItem.summary.ilike(pattern),
                        )
                    )
                type_counts = {
                    str(memory_type_value or "other"): int(count)
                    for memory_type_value, count in (
                        base.with_entities(
                            MemoryItem.memory_type,
                            func.count(MemoryItem.id),
                        )
                        .group_by(MemoryItem.memory_type)
                        .all()
                    )
                }
                if memory_type:
                    base = base.filter(MemoryItem.memory_type == memory_type)
                total = base.count()
                rows = (
                    base.order_by(
                        MemoryItem.importance.desc(),
                        MemoryItem.created_at.desc(),
                    )
                    .offset(max(0, int(offset)))
                    .limit(max(1, min(int(limit), 100)))
                    .all()
                )
                return {
                    "memories": [
                        self._serialize_managed_memory(row) for row in rows
                    ],
                    "total": total,
                    "type_counts": type_counts,
                    "limit": max(1, min(int(limit), 100)),
                    "offset": max(0, int(offset)),
                    "has_more": max(0, int(offset)) + len(rows) < total,
                    "next_offset": (
                        max(0, int(offset)) + len(rows)
                        if max(0, int(offset)) + len(rows) < total
                        else None
                    ),
                    "query": normalized_query,
                    "type_filter": memory_type,
                }
        except Exception as e:
            logger.warning("获取分页记忆失败: %s", e)
            return {
                "memories": [],
                "total": 0,
                "type_counts": {},
                "limit": max(1, min(int(limit), 100)),
                "offset": max(0, int(offset)),
                "has_more": False,
                "next_offset": None,
                "query": str(query or "").strip(),
                "type_filter": memory_type,
            }

    @staticmethod
    def _serialize_managed_memory(m: MemoryItem) -> Dict[str, Any]:
        return {
            "id": m.memory_id,
            "type": m.memory_type,
            "summary": m.summary,
            "content": m.content,
            "emotion": m.emotion,
            "intensity": m.emotion_intensity,
            "importance": m.importance,
            "access_count": m.access_count,
            "created_at": utc_isoformat(m.created_at),
            "temporal_note": memory_temporal_note(
                " ".join(filter(None, [m.summary or "", m.content or ""])),
                utc_isoformat(m.created_at),
            ),
            "last_accessed": utc_isoformat(m.last_accessed),
            "source_message_id": m.source_message_id,
            "user_confirmed": bool(m.user_confirmed),
            "sensitivity": m.sensitivity or "normal",
            "expires_at": utc_isoformat(m.expires_at),
            "is_expired": bool(
                m.expires_at and m.expires_at <= datetime.utcnow()
            ),
        }
    
    async def get_memory_statistics(self, user_id: str) -> Dict[str, Any]:
        """
        获取用户记忆统计信息
        
        Args:
            user_id: 用户ID
            
        Returns:
            统计数据
        """
        try:
            with DatabaseManager() as db:
                from sqlalchemy import func
                
                # 总记忆数
                total_count = db.db.query(func.count(MemoryItem.id)).filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True
                ).scalar()
                
                # 按类型统计
                type_stats = db.db.query(
                    MemoryItem.memory_type,
                    func.count(MemoryItem.id).label('count')
                ).filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True
                ).group_by(MemoryItem.memory_type).all()
                
                # 平均重要性
                avg_importance = db.db.query(func.avg(MemoryItem.importance)).filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True
                ).scalar()
                
                return {
                    "total_count": total_count or 0,
                    "avg_importance": float(avg_importance) if avg_importance else 0,
                    "by_type": [
                        {"type": t.memory_type, "count": t.count}
                        for t in type_stats
                    ]
                }
        except Exception as e:
            logger.warning("获取记忆统计失败: %s", e)
            return {"total_count": 0, "avg_importance": 0, "by_type": []}

    async def confirm_memory(self, user_id: str, memory_id: str, confirmed: bool) -> bool:
        with DatabaseManager() as db:
            item = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.memory_id == memory_id,
                    MemoryItem.is_active == True,
                )
                .first()
            )
            if not item:
                return False
            item.user_confirmed = confirmed
            db.db.commit()
            return True

    async def update_memory_retention(
        self,
        user_id: str,
        memory_id: str,
        *,
        sensitivity: str,
        expires_at: Optional[datetime],
    ) -> bool:
        with DatabaseManager() as db:
            item = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.memory_id == memory_id,
                    MemoryItem.is_active == True,
                )
                .first()
            )
            if not item:
                return False
            item.sensitivity = sensitivity
            item.expires_at = expires_at
            if sensitivity == "sensitive" and not item.user_confirmed:
                item.user_confirmed = False
            db.db.commit()
            return True

    async def get_memory_timeline(
        self,
        user_id: str,
        limit: int = 100,
        include_expired: bool = False,
    ) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            query = db.db.query(MemoryItem).filter(
                MemoryItem.user_id == user_id,
                MemoryItem.is_active == True,
            )
            if not include_expired:
                query = query.filter(
                    (MemoryItem.expires_at.is_(None))
                    | (MemoryItem.expires_at > datetime.utcnow())
                )
            rows = query.order_by(MemoryItem.created_at.desc()).limit(limit).all()
            return [
                {
                    "memory_id": row.memory_id,
                    "session_id": row.session_id,
                    "source_message_id": row.source_message_id,
                    "type": row.memory_type,
                    "summary": row.summary,
                    "content": row.content,
                    "emotion": row.emotion,
                    "importance": row.importance,
                    "sensitivity": row.sensitivity or "normal",
                    "user_confirmed": bool(row.user_confirmed),
                    "expires_at": utc_isoformat(row.expires_at),
                    "is_expired": bool(row.expires_at and row.expires_at <= datetime.utcnow()),
                    "created_at": utc_isoformat(row.created_at),
                }
                for row in rows
            ]

