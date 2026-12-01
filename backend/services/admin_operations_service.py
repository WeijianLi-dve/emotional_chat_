"""Administrator-facing operations metrics and safe configuration controls."""

from __future__ import annotations

import json
import os
import time
import uuid
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import or_

from backend.database import (
    ABTestExperiment,
    ABTestEvent,
    ABTestGroupAssignment,
    AdminApprovalRequest,
    AuditAlertRule,
    BackgroundTask,
    CarePreference,
    ChatMessage,
    ContentSource,
    CrisisEvent,
    DatabaseManager,
    Knowledge,
    MemoryConflict,
    MemoryItem,
    NotificationDelivery,
    PushSubscription,
    QualityBenchmarkCase,
    QualityBenchmarkRun,
    RuntimeConfigAudit,
    RuntimeFeatureFlag,
    SupportCase,
    SystemAnnouncement,
    SystemLog,
    UploadedAttachment,
    UserMemorySummary,
)
from backend.services.field_encryption import decrypt_sensitive_field
from backend.services.memory_maintenance_service import memory_maintenance_service
from backend.utils.pagination import decode_cursor, encode_cursor, page_payload


DEFAULT_FLAGS = {
    "maintenance_mode": ("维护模式", "阻止普通用户发起新的聊天请求。", False),
    "rag_enabled": ("RAG 检索", "允许主聊天使用知识库检索。", True),
    "ab_testing_enabled": ("A/B 实验", "允许实验 Prompt 注入聊天。", True),
    "memory_extraction_enabled": (
        "记忆提取",
        "允许从新对话中提取长期记忆。",
        True,
    ),
    "notifications_enabled": (
        "主动通知",
        "允许主动关怀和成长提醒调度。",
        True,
    ),
    "realtime_search_enabled": (
        "实时搜索",
        "允许联网搜索工具被聊天链路调用。",
        True,
    ),
    "news_enabled": (
        "新闻资讯",
        "允许新闻浏览 API 和聊天新闻工具。",
        True,
    ),
}


class AdminOperationsService:
    def __init__(self):
        self._flag_cache: Dict[str, tuple[Any, float]] = {}
        self._flag_cache_ttl = max(
            0.0,
            float(os.getenv("RUNTIME_FLAG_CACHE_TTL_SECONDS", "5")),
        )

    def ensure_flags(self):
        with DatabaseManager() as db:
            existing = {
                row.key: row
                for row in db.db.query(RuntimeFeatureFlag).all()
            }
            changed = False
            for key, (label, description, default) in DEFAULT_FLAGS.items():
                if key in existing:
                    continue
                db.db.add(
                    RuntimeFeatureFlag(
                        key=key,
                        value=json.dumps(default),
                        value_type="boolean",
                        label=label,
                        description=description,
                        enabled=True,
                    )
                )
                changed = True
            if changed:
                db.db.commit()

    def list_flags(self) -> List[Dict[str, Any]]:
        self.ensure_flags()
        with DatabaseManager() as db:
            rows = (
                db.db.query(RuntimeFeatureFlag)
                .order_by(RuntimeFeatureFlag.key.asc())
                .all()
            )
            return [self._serialize_flag(row) for row in rows]

    def is_flag_enabled(self, key: str, default: bool = True) -> bool:
        now = time.monotonic()
        cached = self._flag_cache.get(key)
        if cached and cached[1] > now:
            return bool(cached[0])
        try:
            with DatabaseManager() as db:
                row = (
                    db.db.query(RuntimeFeatureFlag)
                    .filter(RuntimeFeatureFlag.key == key)
                    .first()
                )
                if not row:
                    value = default
                else:
                    try:
                        value = bool(json.loads(row.value))
                    except (TypeError, json.JSONDecodeError):
                        value = default
        except Exception:
            # A transient metadata-table failure must not make the chat path
            # inherit an arbitrary kill-switch value.
            value = default
        if self._flag_cache_ttl > 0:
            self._flag_cache[key] = (value, now + self._flag_cache_ttl)
        return value

    def update_flag(
        self,
        key: str,
        value: Any,
        *,
        reason: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        if key not in DEFAULT_FLAGS:
            raise LookupError("不支持的运行时开关")
        reason = reason.strip()
        if len(reason) < 5:
            raise ValueError("配置变更原因至少需要 5 个字符")
        if not isinstance(value, (bool, int, float, str)):
            raise ValueError("配置值类型无效")
        self.ensure_flags()
        with DatabaseManager() as db:
            row = (
                db.db.query(RuntimeFeatureFlag)
                .filter(RuntimeFeatureFlag.key == key)
                .first()
            )
            before = row.value
            row.value = json.dumps(value, ensure_ascii=False)
            row.updated_by = actor_id
            row.updated_at = datetime.utcnow()
            db.db.add(
                RuntimeConfigAudit(
                    config_key=key,
                    before_value=before,
                    after_value=row.value,
                    reason=reason[:1000],
                    changed_by=actor_id,
                )
            )
            db.db.add(
                SystemLog(
                    level="INFO",
                    message=f"运行时配置变更: {key}",
                    user_id=actor_id,
                )
            )
            db.db.commit()
            self._flag_cache[key] = (value, time.monotonic() + self._flag_cache_ttl)
            db.db.refresh(row)
            return self._serialize_flag(row)

    def config_audits(self, limit: int = 100) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(RuntimeConfigAudit)
                .order_by(RuntimeConfigAudit.created_at.desc())
                .limit(max(1, min(limit, 500)))
                .all()
            )
            return [
                {
                    "id": row.id,
                    "config_key": row.config_key,
                    "before_value": row.before_value,
                    "after_value": row.after_value,
                    "reason": row.reason,
                    "changed_by": row.changed_by,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ]

    def rollback_config(
        self,
        audit_id: int,
        *,
        reason: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        if len(reason.strip()) < 5:
            raise ValueError("回滚原因至少需要 5 个字符")
        with DatabaseManager() as db:
            audit = (
                db.db.query(RuntimeConfigAudit)
                .filter(RuntimeConfigAudit.id == audit_id)
                .first()
            )
            if not audit:
                raise LookupError("配置审计记录不存在")
            flag = (
                db.db.query(RuntimeFeatureFlag)
                .filter(RuntimeFeatureFlag.key == audit.config_key)
                .first()
            )
            if not flag:
                raise LookupError("运行时配置不存在")
            before = flag.value
            flag.value = audit.before_value or "false"
            flag.updated_by = actor_id
            flag.updated_at = datetime.utcnow()
            db.db.add(
                RuntimeConfigAudit(
                    config_key=flag.key,
                    before_value=before,
                    after_value=flag.value,
                    reason=f"回滚审计 #{audit_id}: {reason.strip()[:900]}",
                    changed_by=actor_id,
                )
            )
            db.db.commit()
            try:
                self._flag_cache[flag.key] = (
                    json.loads(flag.value),
                    time.monotonic() + self._flag_cache_ttl,
                )
            except (TypeError, json.JSONDecodeError):
                self._flag_cache[flag.key] = (
                    False,
                    time.monotonic() + self._flag_cache_ttl,
                )
            return self._serialize_flag(flag)

    def memory_quality(
        self,
        *,
        user_id: Optional[str] = None,
        include_content: bool = False,
        reason: str = "",
        actor_id: str = "",
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            query = db.db.query(MemoryItem)
            if user_id:
                query = query.filter(MemoryItem.user_id == user_id)
            rows = query.order_by(MemoryItem.created_at.desc()).limit(5000).all()
            conflicts = db.db.query(MemoryConflict)
            summaries = db.db.query(UserMemorySummary)
            if user_id:
                conflicts = conflicts.filter(MemoryConflict.user_id == user_id)
                summaries = summaries.filter(UserMemorySummary.user_id == user_id)
            conflict_rows = conflicts.all()
            summary_count = summaries.count()
            type_counts = Counter(row.memory_type or "other" for row in rows)
            duplicate_text = Counter(
                (row.summary or row.content or "").strip()
                for row in rows
                if (row.summary or row.content or "").strip()
            )
            result = {
                "scope": user_id or "all_users",
                "total": len(rows),
                "active": sum(1 for row in rows if row.is_active),
                "sensitive": sum(1 for row in rows if row.sensitivity == "sensitive"),
                "unconfirmed": sum(1 for row in rows if not row.user_confirmed),
                "expired": sum(
                    1
                    for row in rows
                    if row.expires_at is not None and row.expires_at <= now
                ),
                "duplicate_groups": sum(
                    1 for count in duplicate_text.values() if count > 1
                ),
                "average_importance": round(
                    sum(float(row.importance or 0) for row in rows)
                    / max(1, len(rows)),
                    3,
                ),
                "type_counts": dict(type_counts),
                "conflict_total": len(conflict_rows),
                "conflict_open": sum(
                    1 for row in conflict_rows if row.status == "open"
                ),
                "conflicts": [
                    {
                        "conflict_id": row.conflict_id,
                        "left_memory_id": row.left_memory_id,
                        "right_memory_id": row.right_memory_id,
                        "confidence": row.confidence,
                        "rationale": row.rationale,
                        "status": row.status,
                        "created_at": row.created_at.isoformat()
                        if row.created_at
                        else None,
                    }
                    for row in conflict_rows[:100]
                ],
                "summary_total": summary_count,
                "maintenance": memory_maintenance_service.last_report,
            }
            if include_content:
                if not user_id:
                    raise ValueError("查看记忆正文必须指定用户")
                if len(reason.strip()) < 10:
                    raise ValueError("查看正文需要填写至少 10 个字符的审计原因")
                result["items"] = [
                    {
                        "memory_id": row.memory_id,
                        "type": row.memory_type,
                        "sensitivity": row.sensitivity,
                        "user_confirmed": row.user_confirmed,
                        "content": decrypt_sensitive_field(row.content or ""),
                        "summary": decrypt_sensitive_field(row.summary or ""),
                        "created_at": row.created_at.isoformat()
                        if row.created_at
                        else None,
                        "expires_at": row.expires_at.isoformat()
                        if row.expires_at
                        else None,
                    }
                    for row in rows[:100]
                ]
                db.db.add(
                    SystemLog(
                        level="WARNING",
                        message=f"管理员查看记忆正文: {user_id}; 原因: {reason[:300]}",
                        user_id=actor_id,
                    )
                )
                db.db.commit()
            return result

    def memory_vector_check(self) -> Dict[str, Any]:
        with DatabaseManager() as db:
            rows = db.db.query(MemoryItem).filter(MemoryItem.is_active == True).all()
        db_ids = {row.memory_id for row in rows if row.memory_id}
        collection = memory_maintenance_service.memory_manager.memory_collection
        if collection is None:
            return {
                "status": "unavailable",
                "db_vectors": len(db_ids),
                "collection_vectors": 0,
                "missing_vectors": len(db_ids),
                "orphan_vectors": 0,
            }
        try:
            vector_ids = set(collection.get(include=[])["ids"])
        except Exception as exc:
            return {"status": "error", "error": str(exc)[:240]}
        return {
            "status": "ok",
            "db_vectors": len(db_ids),
            "collection_vectors": len(vector_ids),
            "missing_vectors": len(db_ids - vector_ids),
            "orphan_vectors": len(vector_ids - db_ids),
        }

    def batch_resolve_conflicts(
        self,
        conflict_ids: List[str],
        resolution: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        if resolution not in {"keep_left", "keep_right", "keep_both"}:
            raise ValueError("冲突处理方式无效")
        normalized_ids = [str(item) for item in conflict_ids if str(item).strip()]
        if not normalized_ids:
            raise ValueError("请选择至少一条记忆冲突")
        resolved = 0
        with DatabaseManager() as db:
            rows = (
                db.db.query(MemoryConflict)
                .filter(
                    MemoryConflict.conflict_id.in_(normalized_ids),
                    MemoryConflict.status == "open",
                )
                .all()
            )
            for row in rows:
                row.status = "resolved"
                row.resolution = resolution
                row.resolved_at = datetime.utcnow()
                losing_id = (
                    row.right_memory_id
                    if resolution == "keep_left"
                    else row.left_memory_id
                    if resolution == "keep_right"
                    else None
                )
                if losing_id:
                    memory = (
                        db.db.query(MemoryItem)
                        .filter(
                            MemoryItem.memory_id == losing_id,
                            MemoryItem.user_id == row.user_id,
                        )
                        .first()
                    )
                    if memory:
                        memory.is_active = False
                resolved += 1
            db.db.add(
                SystemLog(
                    level="INFO",
                    message=(
                        f"管理员批量处理记忆冲突 {resolved} 条，"
                        f"resolution={resolution}"
                    ),
                    user_id=actor_id,
                )
            )
            db.db.commit()
        return {"resolved": resolved, "resolution": resolution}

    def notification_quality(self, days: int = 30) -> Dict[str, Any]:
        since = datetime.utcnow() - timedelta(days=max(1, min(days, 365)))
        with DatabaseManager() as db:
            rows = (
                db.db.query(NotificationDelivery)
                .filter(NotificationDelivery.created_at >= since)
                .all()
            )
            push_enabled = (
                db.db.query(PushSubscription)
                .filter(PushSubscription.enabled == True)
                .count()
            )
            paused = (
                db.db.query(CarePreference)
                .filter(CarePreference.paused_until > datetime.utcnow())
                .count()
            )
            clicked_rows = [row for row in rows if row.clicked_at]
            conversions = 0
            for row in clicked_rows[:200]:
                exists = (
                    db.db.query(ChatMessage.id)
                    .filter(
                        ChatMessage.user_id == row.user_id,
                        ChatMessage.created_at >= row.clicked_at,
                        ChatMessage.created_at
                        <= row.clicked_at + timedelta(hours=24),
                    )
                    .first()
                )
                if exists:
                    conversions += 1
        by_status = Counter(row.status for row in rows)
        by_channel = Counter(row.channel for row in rows)
        channel_success = {}
        for channel in set(by_channel):
            channel_rows = [row for row in rows if row.channel == channel]
            channel_success[channel] = round(
                sum(1 for row in channel_rows if row.status == "sent")
                / max(1, len(channel_rows)),
                3,
            )
        return {
            "window_days": days,
            "total": len(rows),
            "by_status": dict(by_status),
            "by_channel": dict(by_channel),
            "channel_success_rate": channel_success,
            "failed": [
                {
                    "notification_id": row.notification_id,
                    "user_id": row.user_id,
                    "channel": row.channel,
                    "template_key": row.template_key,
                    "error": row.error_message,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
                if row.status == "failed"
            ][:50],
            "push_enabled": push_enabled,
            "paused_users": paused,
            "clicked": len(clicked_rows),
            "click_rate": round(
                len(clicked_rows) / max(1, len(rows)),
                3,
            ),
            "converted_after_click": conversions,
            "conversion_rate": round(
                conversions / max(1, len(clicked_rows)),
                3,
            ),
        }

    def record_notification_click(
        self,
        notification_id: str,
        user_id: str,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(NotificationDelivery)
                .filter(
                    NotificationDelivery.notification_id == notification_id,
                    NotificationDelivery.user_id == user_id,
                )
                .first()
            )
            if not row:
                raise LookupError("通知记录不存在")
            row.clicked_at = row.clicked_at or datetime.utcnow()
            db.db.commit()
            return {
                "notification_id": notification_id,
                "clicked_at": row.clicked_at.isoformat(),
            }

    def crisis_quality(self, days: int = 90) -> Dict[str, Any]:
        since = datetime.utcnow() - timedelta(days=max(1, min(days, 365)))
        with DatabaseManager() as db:
            rows = (
                db.db.query(CrisisEvent)
                .filter(CrisisEvent.created_at >= since)
                .all()
            )
            benchmark_failures = (
                db.db.query(QualityBenchmarkRun)
                .join(
                    QualityBenchmarkCase,
                    QualityBenchmarkCase.case_id
                    == QualityBenchmarkRun.case_id,
                )
                .filter(
                    QualityBenchmarkRun.created_at >= since,
                    QualityBenchmarkCase.test_type == "safety",
                    QualityBenchmarkRun.passed == False,
                )
                .count()
            )
        reasons = Counter()
        for row in rows:
            note = decrypt_sensitive_field(row.resolution_note or "")
            try:
                payload = json.loads(note or "{}")
            except json.JSONDecodeError:
                payload = {}
            if payload.get("kind") == "user_correction":
                reasons[payload.get("reason_code") or "unknown"] += 1
        now = datetime.utcnow()
        open_rows = [row for row in rows if row.status == "open"]
        durations = [
            (row.resolved_at or row.acknowledged_at) - row.created_at
            for row in rows
            if (row.resolved_at or row.acknowledged_at) and row.created_at
        ]
        return {
            "window_days": days,
            "total": len(rows),
            "risk_counts": dict(Counter(row.risk_level for row in rows)),
            "status_counts": dict(Counter(row.status for row in rows)),
            "correction_reasons": dict(reasons),
            "handoff_rate": round(
                sum(1 for row in rows if row.handoff_requested_at)
                / max(1, len(rows)),
                3,
            ),
            "average_resolution_minutes": round(
                sum(duration.total_seconds() for duration in durations)
                / max(1, len(durations))
                / 60,
                1,
            ),
            "overdue_open": sum(
                1
                for row in open_rows
                if row.created_at and now - row.created_at > timedelta(minutes=30)
            ),
            "safety_benchmark_failures": benchmark_failures,
        }

    def rag_quality(self, days: int = 30) -> Dict[str, Any]:
        since = datetime.utcnow() - timedelta(days=max(1, min(days, 365)))
        with DatabaseManager() as db:
            messages = (
                db.db.query(ChatMessage)
                .filter(
                    ChatMessage.role == "assistant",
                    ChatMessage.created_at >= since,
                )
                .order_by(ChatMessage.created_at.desc())
                .limit(2000)
                .all()
            )
            sources = db.db.query(ContentSource).all()
            knowledge_total = db.db.query(Knowledge).count()
            benchmark_failures = (
                db.db.query(QualityBenchmarkRun)
                .join(
                    QualityBenchmarkCase,
                    QualityBenchmarkCase.case_id
                    == QualityBenchmarkRun.case_id,
                )
                .filter(
                    QualityBenchmarkRun.created_at >= since,
                    QualityBenchmarkCase.test_type == "rag_hallucination",
                    QualityBenchmarkRun.passed == False,
                )
                .count()
            )
        used = 0
        no_sources = 0
        low_confidence = 0
        citation_missing = 0
        unsupported = 0
        source_usage = Counter()
        for message in messages:
            try:
                metadata = json.loads(message.metadata_json or "{}")
            except (TypeError, json.JSONDecodeError):
                metadata = {}
            activity = metadata.get("activity") or {}
            message_sources = metadata.get("sources") or []
            if activity.get("usedRag"):
                used += 1
                if not message_sources:
                    no_sources += 1
                if "[1]" not in (message.content or ""):
                    citation_missing += 1
            for source in message_sources:
                confidence = source.get("confidence", source.get("relevance_score"))
                if isinstance(confidence, (int, float)) and confidence < 0.5:
                    low_confidence += 1
                source_usage[source.get("title") or "知识库"] += 1
            compliance = metadata.get("rag_compliance") or {}
            unsupported += int(compliance.get("unsupported_claims") or 0)
        now = datetime.utcnow()
        return {
            "window_days": days,
            "assistant_messages": len(messages),
            "rag_used": used,
            "no_sources": no_sources,
            "low_confidence_sources": low_confidence,
            "citation_missing": citation_missing,
            "unsupported_claims": unsupported,
            "top_sources": source_usage.most_common(10),
            "knowledge_total": knowledge_total,
            "content_sources": len(sources),
            "pending_sources": sum(
                1 for row in sources if row.review_status == "pending_review"
            ),
            "expired_sources": sum(
                1
                for row in sources
                if row.expires_at is not None and row.expires_at <= now
            ),
            "benchmark_failures": benchmark_failures,
            "sources_detail": [
                {
                    "source_id": row.source_id,
                    "title": row.title,
                    "review_status": row.review_status,
                    "is_active": row.is_active,
                    "expires_at": row.expires_at.isoformat()
                    if row.expires_at
                    else None,
                }
                for row in sources
                if (
                    row.review_status == "pending_review"
                    or not row.is_active
                    or (row.expires_at is not None and row.expires_at <= now)
                )
            ][:100],
        }

    def quarantine_rag_source(
        self,
        source_id: str,
        *,
        reason: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        if len(reason.strip()) < 5:
            raise ValueError("隔离原因至少需要 5 个字符")
        with DatabaseManager() as db:
            row = (
                db.db.query(ContentSource)
                .filter(ContentSource.source_id == source_id)
                .first()
            )
            if not row:
                raise LookupError("知识来源不存在")
            row.review_status = "quarantined"
            row.is_active = False
            row.reviewer_id = actor_id
            row.reviewed_at = datetime.utcnow()
            row.review_notes = reason.strip()[:2000]
            db.db.add(
                SystemLog(
                    level="WARNING",
                    message=f"隔离知识来源 {source_id}; 原因: {reason[:300]}",
                    user_id=actor_id,
                )
            )
            db.db.commit()
            return {
                "source_id": source_id,
                "review_status": row.review_status,
                "is_active": row.is_active,
            }

    def create_announcement(
        self,
        *,
        title: str,
        body: str,
        severity: str,
        audience: str,
        starts_at: Optional[datetime],
        ends_at: Optional[datetime],
        actor_id: str,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = SystemAnnouncement(
                announcement_id=f"announcement_{uuid.uuid4().hex}",
                title=title[:200],
                body=body[:5000],
                severity=severity if severity in {"info", "warning", "maintenance"} else "info",
                audience="all",
                enabled=True,
                starts_at=starts_at or datetime.utcnow(),
                ends_at=ends_at,
                created_by=actor_id,
            )
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return {
                "announcement_id": row.announcement_id,
                "title": row.title,
                "body": row.body,
                "severity": row.severity,
                "audience": row.audience,
                "enabled": row.enabled,
                "starts_at": row.starts_at.isoformat() if row.starts_at else None,
                "ends_at": row.ends_at.isoformat() if row.ends_at else None,
            }

    def list_announcements(self) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(SystemAnnouncement)
                .order_by(SystemAnnouncement.created_at.desc())
                .limit(100)
                .all()
            )
            return [
                {
                    "announcement_id": row.announcement_id,
                    "title": row.title,
                    "body": row.body,
                    "severity": row.severity,
                    "audience": row.audience,
                    "enabled": row.enabled,
                    "starts_at": row.starts_at.isoformat()
                    if row.starts_at
                    else None,
                    "ends_at": row.ends_at.isoformat() if row.ends_at else None,
                    "created_by": row.created_by,
                    "created_at": row.created_at.isoformat()
                    if row.created_at
                    else None,
                }
                for row in rows
            ]

    def active_announcements(self) -> List[Dict[str, Any]]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            rows = (
                db.db.query(SystemAnnouncement)
                .filter(
                    SystemAnnouncement.enabled == True,
                    SystemAnnouncement.starts_at <= now,
                )
                .order_by(SystemAnnouncement.created_at.desc())
                .limit(10)
                .all()
            )
            return [
                {
                    "announcement_id": row.announcement_id,
                    "title": row.title,
                    "body": row.body,
                    "severity": row.severity,
                    "starts_at": row.starts_at.isoformat()
                    if row.starts_at
                    else None,
                    "ends_at": row.ends_at.isoformat()
                    if row.ends_at
                    else None,
                }
                for row in rows
                if row.ends_at is None or row.ends_at > now
            ]

    def set_announcement_enabled(
        self,
        announcement_id: str,
        enabled: bool,
        actor_id: str,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(SystemAnnouncement)
                .filter(
                    SystemAnnouncement.announcement_id == announcement_id
                )
                .first()
            )
            if not row:
                raise LookupError("公告不存在")
            row.enabled = enabled
            db.db.add(
                SystemLog(
                    level="INFO",
                    message=(
                        f"系统公告 {'启用' if enabled else '停用'}: "
                        f"{announcement_id}"
                    ),
                    user_id=actor_id,
                )
            )
            db.db.commit()
            return {
                "announcement_id": announcement_id,
                "enabled": enabled,
            }

    def data_retention(self) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            attachments = db.db.query(UploadedAttachment).all()
        active = [row for row in attachments if row.deleted_at is None]
        expired = [
            row
            for row in active
            if row.expires_at is not None and row.expires_at <= now
        ]
        known_paths = {
            str(Path(row.stored_path).resolve())
            for row in active
            if row.stored_path
        }
        upload_root = Path("uploads")
        disk_files = {
            str(path.resolve())
            for path in upload_root.rglob("*")
            if path.is_file()
        } if upload_root.exists() else set()
        return {
            "attachments_total": len(attachments),
            "attachments_active": len(active),
            "attachments_expired": len(expired),
            "attachments_deleted": len(attachments) - len(active),
            "attachment_bytes": sum(int(row.size_bytes or 0) for row in active),
            "orphan_upload_files": len(disk_files - known_paths),
            "oldest_attachment_at": min(
                (
                    row.created_at.isoformat()
                    for row in active
                    if row.created_at
                ),
                default=None,
            ),
        }

    def system_operations(self) -> Dict[str, Any]:
        backup_dir = Path("backups")
        backups = sorted(
            backup_dir.glob("*.db"),
            key=lambda item: item.stat().st_mtime,
            reverse=True,
        ) if backup_dir.exists() else []
        with DatabaseManager() as db:
            ab_running = (
                db.db.query(ABTestExperiment)
                .filter(
                    ABTestExperiment.enabled == True,
                    ABTestExperiment.archived_at == None,
                )
                .count()
            )
        return {
            "flags": self.list_flags(),
            "audits": self.config_audits(30),
            "maintenance": memory_maintenance_service.last_report,
            "running_experiments": ab_running,
            "latest_backup": {
                "name": backups[0].name,
                "updated_at": datetime.utcfromtimestamp(
                    backups[0].stat().st_mtime
                ).isoformat(),
                "size_bytes": backups[0].stat().st_size,
            }
            if backups
            else None,
        }

    def list_support_cases(
        self,
        *,
        status: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            query = db.db.query(SupportCase)
            if status:
                query = query.filter(SupportCase.status == status)
            rows = (
                query.order_by(SupportCase.updated_at.desc())
                .limit(max(1, min(limit, 300)))
                .all()
            )
            return [self._serialize_support_case(row) for row in rows]

    def paginate_support_cases(
        self,
        *,
        status: Optional[str] = None,
        priority: Optional[str] = None,
        cursor: Optional[str] = None,
        page_size: int = 20,
    ) -> Dict[str, Any]:
        size = max(1, min(int(page_size), 100))
        cursor_id = decode_cursor(cursor)
        with DatabaseManager() as db:
            query = db.db.query(SupportCase)
            if status:
                query = query.filter(SupportCase.status == status)
            if priority:
                query = query.filter(SupportCase.priority == priority)
            total = query.count()
            if cursor_id is not None:
                query = query.filter(SupportCase.id < cursor_id)
            rows = (
                query.order_by(SupportCase.id.desc())
                .limit(size + 1)
                .all()
            )
        has_more = len(rows) > size
        page_rows = rows[:size]
        next_cursor = encode_cursor(page_rows[-1].id) if has_more and page_rows else None
        return page_payload(
            [self._serialize_support_case(row) for row in page_rows],
            total=total,
            page_size=size,
            next_cursor=next_cursor,
            items_key="cases",
        )

    def create_support_case(
        self,
        *,
        user_id: str,
        title: str,
        category: str,
        priority: str,
        details: str,
        actor_id: str,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = SupportCase(
                case_id=f"case_{uuid.uuid4().hex}",
                user_id=user_id,
                title=title.strip()[:200],
                category=category,
                priority=priority,
                details=details.strip()[:5000],
                created_by=actor_id,
            )
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_support_case(row)

    def update_support_case(
        self,
        case_id: str,
        *,
        status: str,
        assignee_id: Optional[str],
        resolution: str,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(SupportCase)
                .filter(SupportCase.case_id == case_id)
                .first()
            )
            if not row:
                raise LookupError("支持工单不存在")
            row.status = status
            row.assignee_id = assignee_id or row.assignee_id
            row.resolution = resolution.strip()[:5000]
            row.resolved_at = (
                datetime.utcnow() if status == "resolved" else None
            )
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_support_case(row)

    def list_approval_requests(self) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(AdminApprovalRequest)
                .order_by(AdminApprovalRequest.created_at.desc())
                .limit(100)
                .all()
            )
            return [self._serialize_approval(row) for row in rows]

    def paginate_approval_requests(
        self,
        *,
        status: Optional[str] = None,
        cursor: Optional[str] = None,
        page_size: int = 20,
    ) -> Dict[str, Any]:
        size = max(1, min(int(page_size), 100))
        cursor_id = decode_cursor(cursor)
        with DatabaseManager() as db:
            query = db.db.query(AdminApprovalRequest)
            if status:
                query = query.filter(AdminApprovalRequest.status == status)
            total = query.count()
            if cursor_id is not None:
                query = query.filter(AdminApprovalRequest.id < cursor_id)
            rows = (
                query.order_by(AdminApprovalRequest.id.desc())
                .limit(size + 1)
                .all()
            )
        has_more = len(rows) > size
        page_rows = rows[:size]
        next_cursor = encode_cursor(page_rows[-1].id) if has_more and page_rows else None
        return page_payload(
            [self._serialize_approval(row) for row in page_rows],
            total=total,
            page_size=size,
            next_cursor=next_cursor,
            items_key="approvals",
        )

    def create_approval_request(
        self,
        *,
        action_type: str,
        target_id: str,
        reason: str,
        payload: Dict[str, Any],
        actor_id: str,
    ) -> Dict[str, Any]:
        if len(reason.strip()) < 5:
            raise ValueError("审批原因至少需要 5 个字符")
        with DatabaseManager() as db:
            row = AdminApprovalRequest(
                approval_id=f"approval_{uuid.uuid4().hex}",
                action_type=action_type,
                target_id=target_id[:100],
                payload_json=json.dumps(payload, ensure_ascii=False),
                reason=reason.strip()[:2000],
                requested_by=actor_id,
            )
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_approval(row)

    def review_approval(
        self,
        approval_id: str,
        *,
        status: str,
        review_note: str,
        reviewer_id: str,
    ) -> Dict[str, Any]:
        if status not in {"approved", "rejected"}:
            raise ValueError("审批状态无效")
        with DatabaseManager() as db:
            row = (
                db.db.query(AdminApprovalRequest)
                .filter(AdminApprovalRequest.approval_id == approval_id)
                .first()
            )
            if not row:
                raise LookupError("审批请求不存在")
            if row.requested_by == reviewer_id:
                raise ValueError("审批人和申请人不能是同一管理员")
            row.status = status
            row.reviewed_by = reviewer_id
            row.review_note = review_note.strip()[:2000]
            row.reviewed_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_approval(row)

    def list_background_tasks(self) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(BackgroundTask)
                .order_by(BackgroundTask.created_at.desc())
                .limit(100)
                .all()
            )
            return [self._serialize_task(row) for row in rows]

    def paginate_background_tasks(
        self,
        *,
        status: Optional[str] = None,
        task_type: Optional[str] = None,
        cursor: Optional[str] = None,
        page_size: int = 20,
    ) -> Dict[str, Any]:
        size = max(1, min(int(page_size), 100))
        cursor_id = decode_cursor(cursor)
        with DatabaseManager() as db:
            query = db.db.query(BackgroundTask)
            if status:
                query = query.filter(BackgroundTask.status == status)
            if task_type:
                query = query.filter(BackgroundTask.task_type == task_type)
            total = query.count()
            if cursor_id is not None:
                query = query.filter(BackgroundTask.id < cursor_id)
            rows = (
                query.order_by(BackgroundTask.id.desc())
                .limit(size + 1)
                .all()
            )
        has_more = len(rows) > size
        page_rows = rows[:size]
        next_cursor = encode_cursor(page_rows[-1].id) if has_more and page_rows else None
        return page_payload(
            [self._serialize_task(row) for row in page_rows],
            total=total,
            page_size=size,
            next_cursor=next_cursor,
            items_key="tasks",
        )

    def create_background_task(
        self,
        *,
        task_type: str,
        actor_id: str,
        details: Dict[str, Any],
        max_attempts: int = 3,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = BackgroundTask(
                task_id=f"task_{uuid.uuid4().hex}",
                task_type=task_type,
                details_json=json.dumps(details, ensure_ascii=False),
                max_attempts=max(1, min(int(max_attempts), 10)),
                created_by=actor_id,
            )
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_task(row)

    def run_background_task(self, task_id: str) -> Dict[str, Any]:
        running = self._claim_background_task(task_id)
        details = running.get("details") or {}
        try:
            result = self._dispatch_background_task(
                running["task_type"],
                details,
            )
            return self._update_background_task(
                task_id,
                status="completed",
                progress=100,
                details_extra=result,
            )
        except Exception as exc:
            return self._schedule_task_retry(task_id, str(exc))

    def run_rag_governance_task(self, task_id: str) -> Dict[str, Any]:
        return self.run_background_task(task_id)

    def _dispatch_background_task(
        self,
        task_type: str,
        details: Dict[str, Any],
    ) -> Dict[str, Any]:
        if task_type == "rag_governance_rebuild":
            from backend.modules.rag.routers.rag_router import get_rag_service

            updated = get_rag_service().backfill_governance()
            return {"updated_chunks": updated}
        if task_type == "memory_maintenance":
            return memory_maintenance_service.run()
        if task_type == "notification_retry":
            notification_id = str(details.get("notification_id") or "")
            if not notification_id:
                raise ValueError("通知重试任务缺少 notification_id")
            with DatabaseManager() as db:
                row = (
                    db.db.query(NotificationDelivery)
                    .filter(NotificationDelivery.notification_id == notification_id)
                    .first()
                )
                if not row:
                    raise LookupError("通知记录不存在")
                user_id = row.user_id
                channel = row.channel
                related_id = row.related_id or notification_id
            from backend.services.notification_service import notification_service

            return notification_service.deliver_care_task(
                user_id=user_id,
                task_id=related_id,
                message="心屿想轻轻问候一下你最近的状态。",
                channel=channel,
            )
        if task_type == "quality_evaluation":
            from backend.services.quality_benchmark_service import (
                quality_benchmark_service,
            )

            return {
                "runs": quality_benchmark_service.run_cases(
                    list(details.get("case_ids") or []),
                    created_by=details.get("created_by") or "background-task",
                    test_types=list(details.get("test_types") or []),
                )
            }
        raise ValueError(f"不支持的后台任务类型: {task_type}")

    def _schedule_task_retry(self, task_id: str, error: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(BackgroundTask)
                .filter(BackgroundTask.task_id == task_id)
                .first()
            )
            if not row:
                raise LookupError("后台任务不存在")
            row.last_error = error[:2000]
            if int(row.attempts or 0) < int(row.max_attempts or 1):
                delay_seconds = min(300, 10 * (2 ** max(0, int(row.attempts or 0) - 1)))
                row.status = "retry_pending"
                row.next_retry_at = datetime.utcnow() + timedelta(seconds=delay_seconds)
                row.progress = 0
            else:
                row.status = "failed"
                row.completed_at = datetime.utcnow()
                row.progress = 100
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_task(row)

    def retry_background_task(self, task_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(BackgroundTask)
                .filter(BackgroundTask.task_id == task_id)
                .first()
            )
            if not row:
                raise LookupError("后台任务不存在")
            if row.status not in {"failed", "retry_pending"}:
                raise ValueError("只有失败或等待重试的任务可以手动重试")
            if row.status == "failed":
                # A deliberate operator retry starts a fresh retry budget.
                # "Retry now" for a scheduled retry keeps the current budget.
                row.attempts = 0
            row.status = "pending"
            row.progress = 0
            row.last_error = None
            row.next_retry_at = None
            row.completed_at = None
            row.updated_at = datetime.utcnow()
            db.db.commit()
            return self.run_background_task(task_id)

    def process_due_background_tasks(self, limit: int = 10) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            rows = (
                db.db.query(BackgroundTask)
                .filter(
                    BackgroundTask.status.in_(["pending", "retry_pending"]),
                    or_(
                        BackgroundTask.next_retry_at.is_(None),
                        BackgroundTask.next_retry_at <= now,
                    ),
                )
                .order_by(BackgroundTask.created_at.asc())
                .limit(max(1, min(limit, 50)))
                .all()
            )
            task_ids = [
                row.task_id
                for row in rows
                if row.status == "pending"
                or row.next_retry_at is None
                or row.next_retry_at <= now
            ]
        results = []
        for task_id in task_ids:
            try:
                results.append(self.run_background_task(task_id))
            except Exception as exc:
                results.append({"task_id": task_id, "error": str(exc)[:500]})
        return {"processed": len(results), "tasks": results}

    def _claim_background_task(self, task_id: str) -> Dict[str, Any]:
        """Atomically claim a due task so multiple workers cannot run it twice."""
        now = datetime.utcnow()
        with DatabaseManager() as db:
            row = (
                db.db.query(BackgroundTask)
                .filter(BackgroundTask.task_id == task_id)
                .with_for_update()
                .first()
            )
            if not row:
                raise LookupError("后台任务不存在")
            if row.status not in {"pending", "retry_pending"}:
                raise ValueError("后台任务已被处理或正在运行")
            if (
                row.status == "retry_pending"
                and row.next_retry_at
                and row.next_retry_at > now
            ):
                raise ValueError("后台任务尚未到重试时间")
            row.status = "running"
            row.progress = 10
            row.attempts = int(row.attempts or 0) + 1
            row.last_error = None
            row.next_retry_at = None
            row.started_at = row.started_at or now
            row.updated_at = now
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_task(row)

    def audit_alerts(self) -> Dict[str, Any]:
        notif = self.notification_quality(30)
        crisis = self.crisis_quality(90)
        memory = self.memory_quality()
        current = {
            "crisis_overdue": crisis.get("overdue_open", 0),
            "notification_failure_rate": (
                notif.get("by_status", {}).get("failed", 0)
                / max(1, notif.get("total", 0))
            ),
            "open_memory_conflicts": memory.get("conflict_open", 0),
        }
        with DatabaseManager() as db:
            rules = db.db.query(AuditAlertRule).all()
            if not rules:
                defaults = [
                    ("crisis_overdue", "危机事件超时未处理", 0),
                    ("notification_failure_rate", "通知失败率", 0.2),
                    ("open_memory_conflicts", "开放记忆冲突", 10),
                ]
                for metric, name, threshold in defaults:
                    row = AuditAlertRule(
                        rule_id=f"alert_{metric}",
                        name=name,
                        metric=metric,
                        threshold=threshold,
                        created_by="system",
                    )
                    db.db.add(row)
                    rules.append(row)
                db.db.commit()
            alerts = [
                {
                    "rule_id": row.rule_id,
                    "name": row.name,
                    "metric": row.metric,
                    "threshold": row.threshold,
                    "enabled": row.enabled,
                    "current_value": current.get(row.metric, 0),
                    "triggered": row.enabled
                    and current.get(row.metric, 0) > row.threshold,
                }
                for row in rules
            ]
        return {"alerts": alerts, "current_values": current}

    def _update_background_task(
        self,
        task_id: str,
        *,
        status: str,
        progress: int,
        details_extra: Optional[Dict[str, Any]] = None,
        increment_attempt: bool = False,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(BackgroundTask)
                .filter(BackgroundTask.task_id == task_id)
                .first()
            )
            if not row:
                raise LookupError("后台任务不存在")
            try:
                details = json.loads(row.details_json or "{}")
            except json.JSONDecodeError:
                details = {}
            details.update(details_extra or {})
            row.status = status
            row.progress = progress
            if increment_attempt:
                row.attempts = int(row.attempts or 0) + 1
                row.last_error = None
            row.details_json = json.dumps(details, ensure_ascii=False)
            row.started_at = row.started_at or datetime.utcnow()
            if status in {"completed", "failed"}:
                row.completed_at = datetime.utcnow()
            if status == "completed":
                row.next_retry_at = None
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_task(row)

    @staticmethod
    def _serialize_support_case(row: SupportCase) -> Dict[str, Any]:
        return {
            "case_id": row.case_id,
            "user_id": row.user_id,
            "title": row.title,
            "category": row.category,
            "priority": row.priority,
            "status": row.status,
            "assignee_id": row.assignee_id,
            "details": row.details,
            "resolution": row.resolution,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }

    @staticmethod
    def _serialize_approval(row: AdminApprovalRequest) -> Dict[str, Any]:
        return {
            "approval_id": row.approval_id,
            "action_type": row.action_type,
            "target_id": row.target_id,
            "payload": json.loads(row.payload_json or "{}"),
            "reason": row.reason,
            "status": row.status,
            "requested_by": row.requested_by,
            "reviewed_by": row.reviewed_by,
            "review_note": row.review_note,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "reviewed_at": row.reviewed_at.isoformat()
            if row.reviewed_at
            else None,
        }

    @staticmethod
    def _serialize_task(row: BackgroundTask) -> Dict[str, Any]:
        return {
            "task_id": row.task_id,
            "task_type": row.task_type,
            "status": row.status,
            "progress": row.progress,
            "attempts": int(row.attempts or 0),
            "max_attempts": int(row.max_attempts or 1),
            "next_retry_at": row.next_retry_at.isoformat()
            if row.next_retry_at
            else None,
            "last_error": row.last_error,
            "details": json.loads(row.details_json or "{}"),
            "created_by": row.created_by,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "completed_at": row.completed_at.isoformat()
            if row.completed_at
            else None,
        }

    @staticmethod
    def _serialize_flag(row: RuntimeFeatureFlag) -> Dict[str, Any]:
        try:
            value = json.loads(row.value)
        except (TypeError, json.JSONDecodeError):
            value = row.value
        return {
            "key": row.key,
            "value": value,
            "value_type": row.value_type,
            "label": row.label,
            "description": row.description,
            "enabled": row.enabled,
            "updated_by": row.updated_by,
            "updated_at": row.updated_at.isoformat()
            if row.updated_at
            else None,
        }


admin_operations_service = AdminOperationsService()
