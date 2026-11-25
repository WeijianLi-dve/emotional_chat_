#!/usr/bin/env python3
"""
A/B测试管理器
统一管理实验配置、分流、日志记录等
"""

import json
import time
from typing import Dict, Any, Optional, List
from datetime import datetime, timedelta, timezone
from .group_assigner import GroupAssigner, get_group_assigner
from .event_logger import EventLogger, get_event_logger, EventType
from backend.logging_config import get_logger
from sqlalchemy.exc import IntegrityError

logger = get_logger(__name__)


def normalize_experiment_datetime(value: Optional[datetime]) -> Optional[datetime]:
    """Store all experiment times as naive UTC for SQLite/MySQL compatibility."""
    if value is None:
        return None
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


class ABTestConfig:
    """A/B测试配置"""
    
    def __init__(
        self,
        experiment_id: str,
        name: str,
        description: str,
        groups: List[str],
        weights: List[float],
        start_date: datetime,
        end_date: Optional[datetime] = None,
        enabled: bool = True,
        metadata: Optional[Dict[str, Any]] = None
    ):
        """
        初始化实验配置
        
        Args:
            experiment_id: 实验ID（唯一标识）
            name: 实验名称
            description: 实验描述
            groups: 实验组列表，如 ["A", "B"]
            weights: 各组权重，如 [0.5, 0.5]
            start_date: 开始时间
            end_date: 结束时间（可选）
            enabled: 是否启用
            metadata: 额外元数据
        """
        self.experiment_id = experiment_id
        self.name = name
        self.description = description
        self.groups = groups
        self.weights = weights
        self.start_date = normalize_experiment_datetime(start_date)
        self.end_date = normalize_experiment_datetime(end_date)
        self.enabled = enabled
        self.metadata = metadata or {}
        
        # 验证
        if len(groups) != len(weights):
            raise ValueError("groups和weights长度必须一致")
        if abs(sum(weights) - 1.0) > 0.01:
            raise ValueError("weights总和必须等于1.0")
    
    def is_active(self) -> bool:
        """检查实验是否处于活跃状态"""
        now = datetime.utcnow()
        if not self.enabled:
            return False
        if now < self.start_date:
            return False
        if self.end_date and now > self.end_date:
            return False
        return True
    
    def to_dict(self) -> Dict[str, Any]:
        """转换为字典"""
        return {
            "experiment_id": self.experiment_id,
            "name": self.name,
            "description": self.description,
            "groups": self.groups,
            "weights": self.weights,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat() if self.end_date else None,
            "enabled": self.enabled,
            "metadata": self.metadata,
            "is_active": self.is_active()
        }


class ABTestManager:
    """
    A/B测试管理器
    
    统一管理多个实验，处理分流、日志记录等
    """
    
    def __init__(self, redis_client=None, event_logger: Optional[EventLogger] = None):
        """
        初始化A/B测试管理器
        
        Args:
            redis_client: Redis客户端（可选）
            event_logger: 事件日志记录器（可选）
        """
        self.group_assigner = get_group_assigner(redis_client)
        self.event_logger = event_logger or get_event_logger()
        self.experiments: Dict[str, ABTestConfig] = {}
        self._persisted_assignment_keys = set()
        self._last_db_sync_at = 0.0
        self._db_sync_interval_seconds = 5.0

    def _sync_experiments_from_db(self, *, force: bool = False) -> None:
        """Refresh experiment definitions from the durable database."""
        now = time.monotonic()
        if not force and now - self._last_db_sync_at < self._db_sync_interval_seconds:
            return
        try:
            from backend.database import ABTestExperiment, DatabaseManager

            with DatabaseManager() as db:
                rows = db.db.query(ABTestExperiment).all()
            loaded: Dict[str, ABTestConfig] = {}
            for row in rows:
                try:
                    loaded[row.experiment_id] = ABTestConfig(
                        experiment_id=row.experiment_id,
                        name=row.name,
                        description=row.description or "",
                        groups=json.loads(row.groups or '["A", "B"]'),
                        weights=json.loads(row.weights or "[0.5, 0.5]"),
                        start_date=row.start_date,
                        end_date=row.end_date,
                        enabled=bool(row.enabled),
                        metadata=json.loads(row.extra_metadata or "{}"),
                    )
                except (TypeError, ValueError, json.JSONDecodeError) as exc:
                    logger.warning("跳过无效 A/B 实验 %s: %s", row.experiment_id, exc)
            if loaded or rows:
                self.experiments = loaded
            self._last_db_sync_at = now
        except Exception as exc:
            # Tests and temporary database outages keep the local registry.
            logger.warning("同步 A/B 实验失败，继续使用进程缓存: %s", exc)
    
    def register_experiment(self, config: ABTestConfig):
        """
        注册实验
        
        Args:
            config: 实验配置
        """
        self.experiments[config.experiment_id] = config
        logger.info(f"注册实验: {config.experiment_id} - {config.name}")
    
    def get_experiment(self, experiment_id: str) -> Optional[ABTestConfig]:
        """获取实验配置"""
        return self.experiments.get(experiment_id)

    def _get_persisted_group(
        self,
        user_id: str,
        experiment_id: str,
    ) -> Optional[str]:
        """Read the durable assignment before doing a new random assignment."""
        from backend.database import ABTestGroupAssignment, DatabaseManager

        try:
            with DatabaseManager() as db:
                row = (
                    db.db.query(ABTestGroupAssignment.group)
                    .filter(
                        ABTestGroupAssignment.user_id == user_id,
                        ABTestGroupAssignment.experiment_id == experiment_id,
                    )
                    .order_by(ABTestGroupAssignment.id.asc())
                    .first()
                )
            group = row[0] if row else None
            if group:
                self.group_assigner.remember_group(user_id, experiment_id, group)
            return group
        except Exception as exc:
            logger.warning("读取 A/B 持久分组失败: %s", exc)
            return self.group_assigner.get_user_group(user_id, experiment_id)

    def get_user_group(self, user_id: str, experiment_id: str) -> Optional[str]:
        """Return the durable group, falling back to the process cache."""
        group = self._get_persisted_group(user_id, experiment_id)
        if group:
            return group
        return self.group_assigner.get_user_group(user_id, experiment_id)
    
    def assign_user_to_group(
        self,
        user_id: str,
        experiment_id: str,
        force_group: Optional[str] = None
    ) -> Optional[str]:
        """
        为用户分配实验组
        
        Args:
            user_id: 用户ID
            experiment_id: 实验ID
            force_group: 强制分配到指定组（用于测试）
        
        Returns:
            分配的组名，如果实验不存在或未激活则返回None
        """
        config = self.get_experiment(experiment_id)
        if not config:
            logger.warning(f"实验不存在: {experiment_id}")
            return None
        
        if not config.is_active():
            logger.warning(f"实验未激活: {experiment_id}")
            return None
        
        if force_group:
            # 强制分配（用于测试）
            if force_group in config.groups:
                self._persist_assignment(
                    user_id=user_id,
                    experiment_id=experiment_id,
                    group=force_group,
                )
                return force_group
            else:
                logger.warning(f"强制组 {force_group} 不在实验组列表中")
                return None
        
        # 正常分配：数据库分配优先，避免多 worker 或重启后重新分组。
        previous_group = self._get_persisted_group(user_id, experiment_id)
        if previous_group in config.groups:
            return previous_group
        group = self.group_assigner.assign_group(
            user_id=user_id,
            experiment_id=experiment_id,
            groups=config.groups,
            weights=config.weights
        )
        self._persist_assignment(
            user_id=user_id,
            experiment_id=experiment_id,
            group=group,
        )

        if previous_group is None:
            self.event_logger.log_event(
                user_id=user_id,
                experiment_id=experiment_id,
                group=group,
                event_type=EventType.SESSION_START,
                data={"action": "group_assigned"}
            )

        return group

    def _persist_assignment(self, *, user_id: str, experiment_id: str, group: str):
        """Persist each automatic or forced assignment once per process."""
        key = (experiment_id, user_id, group)
        if key in self._persisted_assignment_keys:
            return
        from backend.database import ABTestGroupAssignment, DatabaseManager

        with DatabaseManager() as db:
            row = (
                db.db.query(ABTestGroupAssignment)
                .filter(
                    ABTestGroupAssignment.user_id == user_id,
                    ABTestGroupAssignment.experiment_id == experiment_id,
                )
                .first()
            )
            if row:
                row.group = group
                row.updated_at = datetime.utcnow()
            else:
                db.db.add(
                    ABTestGroupAssignment(
                        user_id=user_id,
                        experiment_id=experiment_id,
                        group=group,
                    )
                )
            try:
                db.db.commit()
            except IntegrityError:
                # Two workers may assign the same user simultaneously. The
                # composite unique key makes the durable value authoritative.
                db.db.rollback()
                row = (
                    db.db.query(ABTestGroupAssignment)
                    .filter(
                        ABTestGroupAssignment.user_id == user_id,
                        ABTestGroupAssignment.experiment_id == experiment_id,
                    )
                    .first()
                )
                if row and row.group != group:
                    row.group = group
                    row.updated_at = datetime.utcnow()
                    db.db.commit()
        self._persisted_assignment_keys.add(key)
    
    def log_response(
        self,
        user_id: str,
        experiment_id: str,
        session_id: str,
        user_message: str,
        bot_response: str,
        response_time: float,
        model_used: str,
        prompt_version: Optional[str] = None,
        **metadata,
    ):
        """
        记录响应事件
        
        Args:
            user_id: 用户ID
            experiment_id: 实验ID
            session_id: 会话ID
            user_message: 用户消息
            bot_response: 机器人回复
            response_time: 响应时间（秒）
            model_used: 使用的模型
            prompt_version: Prompt版本
        """
        # 获取用户所在组
        group = self.get_user_group(user_id, experiment_id)
        if not group:
            logger.warning(f"用户 {user_id} 未分配到实验 {experiment_id} 的任何组")
            return
        
        self.event_logger.log_response_received(
            user_id=user_id,
            experiment_id=experiment_id,
            group=group,
            session_id=session_id,
            user_message=user_message,
            bot_response=bot_response,
            response_time=response_time,
            model_used=model_used,
            prompt_version=prompt_version,
            **metadata,
        )

    def log_feedback(
        self,
        *,
        user_id: str,
        session_id: str,
        feedback_type: str,
        rating: float,
    ):
        """Attach general user feedback to active experiment assignments."""
        for experiment in self.get_active_experiments():
            group = self.get_user_group(user_id, experiment.experiment_id)
            if not group:
                continue
            self.event_logger.log_event(
                user_id=user_id,
                experiment_id=experiment.experiment_id,
                group=group,
                event_type=EventType.FEEDBACK_SUBMITTED,
                data={
                    "session_id": session_id,
                    "feedback_type": feedback_type,
                    "rating": rating,
                    "helpful": feedback_type == "felt_heard" or rating >= 4,
                },
            )
    
    def log_rating(
        self,
        user_id: str,
        experiment_id: str,
        session_id: str,
        rating: float,
        rating_type: str = "overall"
    ):
        """
        记录用户评分
        
        Args:
            user_id: 用户ID
            experiment_id: 实验ID
            session_id: 会话ID
            rating: 评分（1-5）
            rating_type: 评分类型
        """
        group = self.get_user_group(user_id, experiment_id)
        if not group:
            return
        
        self.event_logger.log_user_rating(
            user_id=user_id,
            experiment_id=experiment_id,
            group=group,
            session_id=session_id,
            rating=rating,
            rating_type=rating_type
        )
    
    def get_active_experiments(self) -> List[ABTestConfig]:
        """获取所有活跃的实验"""
        self._sync_experiments_from_db()
        return [config for config in self.experiments.values() if config.is_active()]
    
    def list_experiments(self) -> List[Dict[str, Any]]:
        """列出所有实验"""
        self._sync_experiments_from_db(force=True)
        return [config.to_dict() for config in self.experiments.values()]


# 全局实例（可选）
_global_manager: Optional[ABTestManager] = None


def get_ab_test_manager(redis_client=None) -> ABTestManager:
    """
    获取全局A/B测试管理器实例
    
    Args:
        redis_client: Redis客户端
    
    Returns:
        ABTestManager实例
    """
    global _global_manager
    if _global_manager is None:
        _global_manager = ABTestManager(redis_client)
    return _global_manager

