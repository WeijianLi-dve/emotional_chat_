"""Personal-user dashboard, search, safety, backup, continuity, and favorites."""

from __future__ import annotations

import base64
import json
import os
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from sqlalchemy import func

from backend.auth.security import hash_password, verify_password
from backend.database import (
    ChatMessage,
    ChatSession,
    ContinuityPromptDismissal,
    DatabaseManager,
    EmotionAnalysis,
    GrowthPlan,
    GrowthPlanCheckin,
    GrowthReminder,
    GrowthReview,
    GrowthTimelineEvent,
    MemoryItem,
    MoodJournalEntry,
    PersonalSafetyPlan,
    RecommendationFeedback,
    SelfHelpFavorite,
    SelfHelpPracticeRecord,
    TrustedContact,
    UserFeedback,
    UserAppLockSetting,
    UserContentFavorite,
    UserMemorySummary,
)
from backend.services.field_encryption import (
    decrypt_sensitive_field,
    encrypt_sensitive_field,
)
from backend.utils.datetime_utils import utc_isoformat
from backend.services.growth_insight_service import growth_insight_service
from backend.services.privacy_service import privacy_service
from backend.services.proactive_care_service import proactive_care_service
from backend.memory_manager import MemoryManager


def _json_list(value: Optional[str]) -> List[Any]:
    try:
        parsed = json.loads(value or "[]")
    except (TypeError, json.JSONDecodeError):
        return []
    return parsed if isinstance(parsed, list) else []


class PersonalProductService:
    """Keep personal-product features user-scoped and privacy-first."""

    def dashboard(self, user_id: str) -> Dict[str, Any]:
        now = datetime.utcnow()
        today = datetime(now.year, now.month, now.day)
        with DatabaseManager() as db:
            latest_emotion = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= today,
                )
                .order_by(EmotionAnalysis.created_at.desc())
                .first()
            )
            today_journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= today,
                )
                .all()
            )
            plans = (
                db.db.query(GrowthPlan)
                .filter(
                    GrowthPlan.user_id == user_id,
                    GrowthPlan.status != "archived",
                )
                .order_by(GrowthPlan.updated_at.desc())
                .limit(8)
                .all()
            )
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= today,
                )
                .all()
            )
            due_reminders = (
                db.db.query(GrowthReminder)
                .filter(
                    GrowthReminder.user_id == user_id,
                    GrowthReminder.enabled == True,
                    GrowthReminder.next_remind_at <= now,
                )
                .count()
            )
            latest_session = (
                db.db.query(ChatSession)
                .filter(
                    ChatSession.user_id == user_id,
                    ChatSession.is_active == True,
                )
                .order_by(ChatSession.updated_at.desc())
                .first()
            )
            latest_journal = (
                db.db.query(MoodJournalEntry)
                .filter(MoodJournalEntry.user_id == user_id)
                .order_by(MoodJournalEntry.created_at.desc())
                .first()
            )
        continuity = self.continuity_prompts(user_id, limit=1)
        return {
            "date": today.date().isoformat(),
            "emotional_state": {
                "emotion": latest_emotion.emotion if latest_emotion else None,
                "intensity": latest_emotion.intensity if latest_emotion else None,
                "journal_count": len(today_journals),
                "journal_mood": latest_journal.mood if latest_journal else None,
            },
            "today": {
                "checkins": len(checkins),
                "average_progress": round(
                    sum(float(item.progress or 0) for item in checkins)
                    / max(1, len(checkins)),
                    1,
                ),
                "due_reminders": due_reminders,
            },
            "plans": [
                {
                    "plan_id": item.plan_id,
                    "title": item.title,
                    "weekly_target": item.weekly_target,
                    "difficulty": item.difficulty_level,
                    "status": item.status,
                    "latest_progress": next(
                        (
                            checkin.progress
                            for checkin in checkins
                            if checkin.plan_id == item.plan_id
                        ),
                        0,
                    ),
                }
                for item in plans
            ],
            "latest_session": {
                "session_id": latest_session.session_id,
                "title": latest_session.title,
                "updated_at": latest_session.updated_at.isoformat()
                if latest_session
                else None,
            }
            if latest_session
            else None,
            "continuity_prompt": continuity[0] if continuity else None,
            "quick_actions": [
                "记录今天的心情",
                "开始一次 3 分钟呼吸",
                "查看成长计划",
                "继续上次对话",
            ],
        }

    def global_search(self, user_id: str, query: str, limit: int = 30):
        keyword = (query or "").strip().lower()
        if not keyword:
            return {"query": query, "results": [], "total": 0}
        results = []
        with DatabaseManager() as db:
            messages = (
                db.db.query(ChatMessage)
                .filter(
                    ChatMessage.user_id == user_id,
                    ChatMessage.content.ilike(f"%{keyword}%"),
                )
                .order_by(ChatMessage.created_at.desc())
                .limit(limit)
                .all()
            )
            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                    (
                        MemoryItem.summary.ilike(f"%{keyword}%")
                        | MemoryItem.content.ilike(f"%{keyword}%")
                    ),
                )
                .order_by(MemoryItem.created_at.desc())
                .limit(limit)
                .all()
            )
            plans = (
                db.db.query(GrowthPlan)
                .filter(
                    GrowthPlan.user_id == user_id,
                    (
                        GrowthPlan.title.ilike(f"%{keyword}%")
                        | GrowthPlan.goal.ilike(f"%{keyword}%")
                    ),
                )
                .order_by(GrowthPlan.updated_at.desc())
                .limit(limit)
                .all()
            )
            events = (
                db.db.query(GrowthTimelineEvent)
                .filter(
                    GrowthTimelineEvent.user_id == user_id,
                    GrowthTimelineEvent.title.ilike(f"%{keyword}%"),
                )
                .order_by(GrowthTimelineEvent.event_date.desc())
                .limit(limit)
                .all()
            )
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(MoodJournalEntry.user_id == user_id)
                .order_by(MoodJournalEntry.created_at.desc())
                .limit(500)
                .all()
            )
        for item in messages:
            results.append(
                self._search_result(
                    "message",
                    str(item.id),
                    item.content[:60],
                    item.content,
                    item.created_at,
                    session_id=item.session_id,
                )
            )
        for item in memories:
            text = item.summary or item.content or ""
            results.append(
                self._search_result(
                    "memory",
                    item.memory_id,
                    text[:60],
                    text,
                    item.created_at,
                )
            )
        for item in plans:
            results.append(
                self._search_result(
                    "plan",
                    item.plan_id,
                    item.title,
                    item.goal or item.motivation or "",
                    item.updated_at,
                )
            )
        for item in events:
            results.append(
                self._search_result(
                    "timeline_event",
                    item.event_id,
                    item.title,
                    decrypt_sensitive_field(item.description) or "",
                    item.event_date,
                )
            )
        for item in journals:
            text = decrypt_sensitive_field(item.note) or ""
            if keyword in text.lower() or keyword in (item.mood or "").lower():
                results.append(
                    self._search_result(
                        "journal",
                        item.entry_id,
                        f"{item.mood} · 强度 {item.intensity}",
                        text,
                        item.created_at,
                    )
                )
        results.sort(key=lambda item: item["date"] or "", reverse=True)
        return {
            "query": query,
            "results": results[:limit],
            "total": len(results[:limit]),
        }

    def get_safety_plan(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(PersonalSafetyPlan)
                .filter(PersonalSafetyPlan.user_id == user_id)
                .first()
            )
            if not row:
                return self._default_safety_plan()
            return {
                "warning_signs": _json_list(row.warning_signs),
                "coping_steps": _json_list(row.coping_steps),
                "safe_environment": decrypt_sensitive_field(row.safe_environment)
                or "",
                "professional_contacts": _json_list(
                    decrypt_sensitive_field(row.professional_contacts)
                ),
                "updated_at": utc_isoformat(row.updated_at),
            }

    def update_safety_plan(
        self,
        user_id: str,
        *,
        warning_signs: List[str],
        coping_steps: List[str],
        safe_environment: str,
        professional_contacts: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(PersonalSafetyPlan)
                .filter(PersonalSafetyPlan.user_id == user_id)
                .first()
            )
            if not row:
                row = PersonalSafetyPlan(user_id=user_id)
                db.db.add(row)
            row.warning_signs = encrypt_sensitive_field(
                json.dumps(warning_signs[:20], ensure_ascii=False)
            )
            row.coping_steps = encrypt_sensitive_field(
                json.dumps(coping_steps[:20], ensure_ascii=False)
            )
            row.safe_environment = encrypt_sensitive_field(safe_environment[:3000])
            row.professional_contacts = encrypt_sensitive_field(
                json.dumps(professional_contacts[:10], ensure_ascii=False)
            )
            row.updated_at = datetime.utcnow()
            db.db.commit()
            return self.get_safety_plan(user_id)

    def list_contacts(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(TrustedContact)
                .filter(TrustedContact.user_id == user_id)
                .order_by(TrustedContact.created_at.desc())
                .all()
            )
            return [self._serialize_contact(row) for row in rows]

    def save_contact(self, user_id: str, payload: Dict[str, Any], contact_id=None):
        with DatabaseManager() as db:
            row = None
            if contact_id:
                row = (
                    db.db.query(TrustedContact)
                    .filter(
                        TrustedContact.contact_id == contact_id,
                        TrustedContact.user_id == user_id,
                    )
                    .first()
                )
                if not row:
                    raise LookupError("可信联系人不存在")
            else:
                row = TrustedContact(
                    contact_id=f"contact_{uuid.uuid4().hex}",
                    user_id=user_id,
                )
                db.db.add(row)
            row.name = str(payload.get("name") or "").strip()[:100]
            row.relationship = str(payload.get("relationship") or "").strip()[:100]
            row.email = encrypt_sensitive_field(payload.get("email", ""))
            row.phone = encrypt_sensitive_field(payload.get("phone", ""))
            row.consent_confirmed = bool(payload.get("consent_confirmed"))
            row.enabled = bool(payload.get("enabled", True))
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_contact(row)

    def _restore_contact(self, user_id: str, payload: Dict[str, Any]) -> bool:
        """Restore one contact without duplicating an existing restored record."""
        contact_id = str(payload.get("contact_id") or "").strip()
        with DatabaseManager() as db:
            row = None
            if contact_id:
                row = (
                    db.db.query(TrustedContact)
                    .filter(TrustedContact.contact_id == contact_id)
                    .first()
                )
                if row and row.user_id != user_id:
                    row = None
                    contact_id = f"contact_{uuid.uuid4().hex}"
                elif row:
                    return False
            if not row:
                contact_id = contact_id or f"contact_{uuid.uuid4().hex}"
                row = TrustedContact(contact_id=contact_id, user_id=user_id)
                db.db.add(row)
            row.name = str(payload.get("name") or "可信联系人").strip()[:100]
            row.relationship = str(payload.get("relationship") or "").strip()[:100]
            row.email = encrypt_sensitive_field(payload.get("email", ""))
            row.phone = encrypt_sensitive_field(payload.get("phone", ""))
            row.consent_confirmed = bool(payload.get("consent_confirmed"))
            row.enabled = bool(payload.get("enabled", True))
            row.updated_at = datetime.utcnow()
            db.db.commit()
            return True

    def delete_contact(self, user_id: str, contact_id: str) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(TrustedContact)
                .filter(
                    TrustedContact.contact_id == contact_id,
                    TrustedContact.user_id == user_id,
                )
                .first()
            )
            if not row:
                return False
            db.db.delete(row)
            db.db.commit()
            return True

    def list_memory_summaries(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(UserMemorySummary)
                .filter(UserMemorySummary.user_id == user_id)
                .order_by(UserMemorySummary.updated_at.desc())
                .all()
            )
            return [self._serialize_memory_summary(row) for row in rows]

    def save_memory_summary(
        self,
        user_id: str,
        payload: Dict[str, Any],
        summary_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = None
            if summary_id:
                row = (
                    db.db.query(UserMemorySummary)
                    .filter(
                        UserMemorySummary.summary_id == summary_id,
                        UserMemorySummary.user_id == user_id,
                    )
                    .first()
                )
                if not row:
                    raise LookupError("记忆摘要不存在")
            else:
                row = UserMemorySummary(
                    summary_id=f"memory_summary_{uuid.uuid4().hex}",
                    user_id=user_id,
                )
                db.db.add(row)
            row.title = str(payload.get("title") or "")[:200]
            row.summary = encrypt_sensitive_field(
                str(payload.get("summary") or "")[:5000]
            )
            row.tags = json.dumps(payload.get("tags") or [], ensure_ascii=False)
            row.source_memory_ids = json.dumps(
                payload.get("source_memory_ids") or [],
                ensure_ascii=False,
            )
            row.user_confirmed = bool(payload.get("user_confirmed"))
            row.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(row)
            return self._serialize_memory_summary(row)

    def _restore_memory_summary(
        self,
        user_id: str,
        payload: Dict[str, Any],
    ) -> bool:
        """Restore a summary while preserving its ID when it is still available."""
        summary_id = str(payload.get("summary_id") or "").strip()
        with DatabaseManager() as db:
            row = None
            if summary_id:
                row = (
                    db.db.query(UserMemorySummary)
                    .filter(UserMemorySummary.summary_id == summary_id)
                    .first()
                )
                if row and row.user_id != user_id:
                    row = None
                    summary_id = f"memory_summary_{uuid.uuid4().hex}"
                elif row:
                    return False
            if not row:
                row = UserMemorySummary(
                    summary_id=summary_id
                    or f"memory_summary_{uuid.uuid4().hex}",
                    user_id=user_id,
                )
                db.db.add(row)
            row.title = str(payload.get("title") or "记忆摘要")[:200]
            row.summary = encrypt_sensitive_field(
                str(payload.get("summary") or "")[:5000]
            )
            row.tags = json.dumps(payload.get("tags") or [], ensure_ascii=False)
            row.source_memory_ids = json.dumps(
                payload.get("source_memory_ids") or [],
                ensure_ascii=False,
            )
            row.user_confirmed = bool(payload.get("user_confirmed"))
            row.updated_at = datetime.utcnow()
            db.db.commit()
            return True

    def generate_memory_summaries(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .order_by(MemoryItem.importance.desc())
                .limit(80)
                .all()
            )
            existing_summaries = (
                db.db.query(UserMemorySummary)
                .filter(UserMemorySummary.user_id == user_id)
                .order_by(UserMemorySummary.created_at.desc())
                .all()
            )
        grouped = defaultdict(list)
        for item in memories:
            grouped[item.memory_type or "other"].append(item)
        labels = {
            "relationship": "重要关系",
            "event": "近期经历",
            "preference": "偏好与边界",
            "commitment": "目标与承诺",
            "concern": "持续关注",
            "other": "其他记忆",
        }
        existing_by_type = defaultdict(list)
        for summary in existing_summaries:
            tags = _json_list(summary.tags)
            for memory_type in grouped:
                if (
                    summary.title == labels.get(memory_type, memory_type)
                    and memory_type in tags
                    and (
                        "auto_generated" in tags
                        or set(tags) == {memory_type}
                    )
                ):
                    existing_by_type[memory_type].append(summary)

        duplicate_ids = []
        for candidates in existing_by_type.values():
            confirmed = [item for item in candidates if item.user_confirmed]
            canonical = confirmed[0] if confirmed else candidates[0]
            for item in candidates:
                if item.summary_id != canonical.summary_id and not item.user_confirmed:
                    duplicate_ids.append(item.summary_id)
        if duplicate_ids:
            with DatabaseManager() as db:
                db.db.query(UserMemorySummary).filter(
                    UserMemorySummary.user_id == user_id,
                    UserMemorySummary.summary_id.in_(duplicate_ids),
                    UserMemorySummary.user_confirmed.is_(False),
                ).delete(synchronize_session=False)
                db.db.commit()

        results = []
        for memory_type, items in grouped.items():
            text = "；".join(
                (item.summary or item.content or "")[:180]
                for item in items[:8]
            )
            payload = {
                "title": labels.get(memory_type, memory_type),
                "summary": text,
                "tags": [memory_type, "auto_generated"],
                "source_memory_ids": [item.memory_id for item in items[:8]],
                "user_confirmed": False,
            }
            candidates = existing_by_type.get(memory_type, [])
            confirmed = next(
                (item for item in candidates if item.user_confirmed),
                None,
            )
            if confirmed:
                results.append(self._serialize_memory_summary(confirmed))
                continue
            summary_id = candidates[0].summary_id if candidates else None
            results.append(
                self.save_memory_summary(
                    user_id,
                    payload,
                    summary_id=summary_id,
                )
            )
        return results

    def delete_memory_summary(self, user_id: str, summary_id: str) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(UserMemorySummary)
                .filter(
                    UserMemorySummary.summary_id == summary_id,
                    UserMemorySummary.user_id == user_id,
                )
                .first()
            )
            if not row:
                return False
            db.db.delete(row)
            db.db.commit()
            return True

    def continuity_prompts(self, user_id: str, limit: int = 3) -> List[Dict[str, Any]]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            dismissed = {
                row.source_memory_id
                for row in db.db.query(ContinuityPromptDismissal)
                .filter(
                    ContinuityPromptDismissal.user_id == user_id,
                    (
                        ContinuityPromptDismissal.dismissed_until.is_(None)
                        | (ContinuityPromptDismissal.dismissed_until > now)
                    ),
                )
                .all()
            }
            memories = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                    MemoryItem.created_at >= now - timedelta(days=45),
                )
                .order_by(MemoryItem.importance.desc())
                .limit(30)
                .all()
            )
        prompts = []
        for item in memories:
            if item.memory_id in dismissed:
                continue
            if item.sensitivity == "sensitive" and not item.user_confirmed:
                continue
            text = item.summary or item.content or ""
            prompts.append(
                {
                    "prompt_id": f"continuity_{item.memory_id}",
                    "source_memory_id": item.memory_id,
                    "title": "上次你提到…",
                    "prompt": f"上次你提到“{text[:100]}”，最近这件事有新的变化吗？",
                    "source_excerpt": text[:180],
                    "memory_type": item.memory_type,
                    "created_at": item.created_at.isoformat()
                    if item.created_at
                    else None,
                }
            )
            if len(prompts) >= limit:
                break
        return prompts

    def dismiss_continuity(
        self,
        user_id: str,
        source_memory_id: str,
        days: int = 14,
        forever: bool = False,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(ContinuityPromptDismissal)
                .filter(
                    ContinuityPromptDismissal.user_id == user_id,
                    ContinuityPromptDismissal.source_memory_id
                    == source_memory_id,
                )
                .first()
            )
            if not row:
                row = ContinuityPromptDismissal(
                    user_id=user_id,
                    source_memory_id=source_memory_id,
                )
                db.db.add(row)
            row.dismissed_until = (
                None
                if forever
                else datetime.utcnow() + timedelta(days=max(1, days))
            )
            db.db.commit()
        return {
            "dismissed": True,
            "forever": forever,
            "source_memory_id": source_memory_id,
        }

    def snooze_continuity(
        self,
        user_id: str,
        source_memory_id: str,
        *,
        hours: int = 24,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            memory = (
                db.db.query(MemoryItem)
                .filter(
                    MemoryItem.user_id == user_id,
                    MemoryItem.memory_id == source_memory_id,
                    MemoryItem.is_active == True,
                )
                .first()
            )
            if not memory:
                raise LookupError("连续性记忆不存在")
            text = (memory.summary or memory.content or "")[:100]
        message = f"上次你提到“{text}”，如果愿意，可以继续聊聊最近的变化。"
        task = proactive_care_service.schedule_continuity_reminder(
            user_id=user_id,
            source_memory_id=source_memory_id,
            message=message,
            delay_hours=hours,
        )
        with DatabaseManager() as db:
            row = (
                db.db.query(ContinuityPromptDismissal)
                .filter(
                    ContinuityPromptDismissal.user_id == user_id,
                    ContinuityPromptDismissal.source_memory_id
                    == source_memory_id,
                )
                .first()
            )
            if not row:
                row = ContinuityPromptDismissal(
                    user_id=user_id,
                    source_memory_id=source_memory_id,
                )
                db.db.add(row)
            row.dismissed_until = (
                datetime.fromisoformat(
                    task["scheduled_at"].replace("Z", "+00:00")
                )
                .astimezone(timezone.utc)
                .replace(tzinfo=None)
            )
            db.db.commit()
        return {
            "snoozed": True,
            "source_memory_id": source_memory_id,
            "scheduled_at": task["scheduled_at"],
            "task_id": task["task_id"],
        }

    def toggle_favorite(
        self,
        user_id: str,
        *,
        resource_type: str,
        resource_id: str,
        title: str,
        summary: str,
        favorite: Optional[bool] = None,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            if resource_type == "message":
                try:
                    message_id = int(resource_id)
                except (TypeError, ValueError) as exc:
                    raise LookupError("消息不存在") from exc
                message = (
                    db.db.query(ChatMessage)
                    .filter(
                        ChatMessage.id == message_id,
                        ChatMessage.user_id == user_id,
                    )
                    .first()
                )
                if not message:
                    raise LookupError("消息不存在或不属于当前用户")
            row = (
                db.db.query(UserContentFavorite)
                .filter(
                    UserContentFavorite.user_id == user_id,
                    UserContentFavorite.resource_type == resource_type,
                    UserContentFavorite.resource_id == resource_id,
                )
                .first()
            )
            should_favorite = not bool(row) if favorite is None else favorite
            if row and not should_favorite:
                db.db.delete(row)
            elif not row and should_favorite:
                db.db.add(
                    UserContentFavorite(
                        favorite_id=f"favorite_{uuid.uuid4().hex}",
                        user_id=user_id,
                        resource_type=resource_type,
                        resource_id=resource_id,
                        title=title[:300],
                        summary=summary[:1000],
                    )
                )
            db.db.commit()
            return {"favorite": should_favorite}

    def list_favorites(self, user_id: str) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(UserContentFavorite)
                .filter(UserContentFavorite.user_id == user_id)
                .order_by(UserContentFavorite.created_at.desc())
                .all()
            )
            return [
                self._serialize_favorite(row, db=db.db) for row in rows
            ]

    def list_favorites_page(
        self,
        user_id: str,
        *,
        limit: int = 24,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return a newest-first favorite page plus aggregate type counts."""
        page_size = max(1, min(int(limit), 100))
        cursor_id = self._decode_favorite_cursor(cursor)
        with DatabaseManager() as db:
            base_query = db.db.query(UserContentFavorite).filter(
                UserContentFavorite.user_id == user_id
            )
            total = base_query.count()
            type_counts = {
                resource_type: count
                for resource_type, count in (
                    base_query.with_entities(
                        UserContentFavorite.resource_type,
                        func.count(UserContentFavorite.id),
                    )
                    .group_by(UserContentFavorite.resource_type)
                    .all()
                )
            }
            page_query = base_query
            if cursor_id is not None:
                page_query = page_query.filter(UserContentFavorite.id < cursor_id)
            rows = (
                page_query.order_by(UserContentFavorite.id.desc())
                .limit(page_size + 1)
                .all()
            )
            has_more = len(rows) > page_size
            page_rows = rows[:page_size]
            next_cursor = (
                self._encode_favorite_cursor(page_rows[-1].id)
                if has_more and page_rows
                else None
            )
            return {
                "favorites": [
                    self._serialize_favorite(row, db=db.db)
                    for row in page_rows
                ],
                "next_cursor": next_cursor,
                "has_more": has_more,
                "limit": page_size,
                "total": total,
                "type_counts": type_counts,
            }

    @staticmethod
    def _serialize_favorite(
        row: UserContentFavorite,
        db=None,
    ) -> Dict[str, Any]:
        result = {
            "favorite_id": row.favorite_id,
            "resource_type": row.resource_type,
            "resource_id": row.resource_id,
            "title": row.title,
            "summary": row.summary,
            "created_at": row.created_at.isoformat()
            if row.created_at
            else None,
        }
        if (
            db is not None
            and row.resource_type in {"answer", "message"}
        ):
            try:
                message_id = int(row.resource_id)
            except (TypeError, ValueError):
                message_id = None
            if message_id is not None:
                message = (
                    db.query(ChatMessage.id, ChatMessage.session_id)
                    .filter(
                        ChatMessage.id == message_id,
                        ChatMessage.user_id == row.user_id,
                    )
                    .first()
                )
                if message:
                    result["session_id"] = message.session_id
                    result["message_id"] = message.id
        return result

    @staticmethod
    def _encode_favorite_cursor(row_id: int) -> str:
        payload = json.dumps({"id": int(row_id)}, separators=(",", ":")).encode(
            "utf-8"
        )
        return base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")

    @staticmethod
    def _decode_favorite_cursor(cursor: Optional[str]) -> Optional[int]:
        if not cursor:
            return None
        try:
            padded = cursor + "=" * (-len(cursor) % 4)
            payload = json.loads(
                base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
            )
            if not isinstance(payload, dict):
                raise ValueError
            row_id = int(payload.get("id"))
        except (ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
            raise ValueError("收藏夹分页游标无效") from exc
        if row_id <= 0:
            raise ValueError("收藏夹分页游标无效")
        return row_id

    def weekly_plan(self, user_id: str) -> Dict[str, Any]:
        recommendations = growth_insight_service.recommend(user_id, days=30)
        selected = recommendations.get("recommendations", [])[:3]
        return {
            "week_start": (
                datetime.utcnow()
                - timedelta(days=datetime.utcnow().weekday())
            )
            .date()
            .isoformat(),
            "recommendations": [
                {
                    **item,
                    "minimum_step": "从 5 分钟或一次最小行动开始。",
                }
                for item in selected
            ],
            "rationale": recommendations.get("plan_context", {}),
            "recurrence_prevention": recommendations.get(
                "recurrence_prevention", []
            ),
        }

    def emotion_action_plan(
        self,
        user_id: str,
        *,
        mood: str,
        intensity: int,
        note: str = "",
    ) -> Dict[str, Any]:
        """Turn a saved mood into one small, user-controlled next step."""
        from backend.services.personal_growth_workspace_service import (
            SELF_HELP_CONTENT,
        )

        mood_key = (mood or "neutral").strip().lower()
        intensity = max(1, min(int(intensity or 5), 10))
        practice_map = {
            "anxious": "breathing_4_6",
            "stressed": "breathing_4_6",
            "angry": "light_stretch",
            "sad": "grounding_54321",
            "lonely": "social_connection",
            "tired": "sleep_wind_down",
            "confused": "grounding_54321",
            "calm": "mood_template_gratitude",
            "happy": "mood_template_gratitude",
        }
        content_id = (
            "grounding_54321"
            if intensity >= 8
            else practice_map.get(mood_key, "breathing_4_6")
        )
        practice = next(
            (
                item
                for item in SELF_HELP_CONTENT
                if item["content_id"] == content_id
            ),
            SELF_HELP_CONTENT[0],
        )
        with DatabaseManager() as db:
            helpful_rows = (
                db.db.query(SelfHelpPracticeRecord)
                .filter(
                    SelfHelpPracticeRecord.user_id == user_id,
                    SelfHelpPracticeRecord.helpful == True,
                )
                .order_by(SelfHelpPracticeRecord.created_at.desc())
                .limit(30)
                .all()
            )
            has_safety_plan = (
                db.db.query(PersonalSafetyPlan)
                .filter(PersonalSafetyPlan.user_id == user_id)
                .first()
                is not None
            )
        if helpful_rows:
            helpful_ids = Counter(
                row.content_id for row in helpful_rows if row.content_id
            )
            preferred_id = helpful_ids.most_common(1)[0][0]
            preferred_practice = next(
                (
                    item
                    for item in SELF_HELP_CONTENT
                    if item["content_id"] == preferred_id
                ),
                None,
            )
            if preferred_practice and intensity < 8:
                practice = preferred_practice

        mood_labels = {
            "anxious": "焦虑",
            "stressed": "紧张",
            "sad": "低落",
            "lonely": "孤单",
            "angry": "生气",
            "tired": "疲惫",
            "confused": "混乱",
            "calm": "安定",
            "happy": "轻快",
        }
        mood_label = mood_labels.get(mood_key, "此刻的感受")
        if intensity >= 8:
            summary = "这次感受比较强。先让身体稳定下来，再决定要不要继续梳理。"
        elif mood_key in {"sad", "lonely", "tired"}:
            summary = "现在不需要一次解决全部，先选一个能让身体或连接感好一点的小动作。"
        else:
            summary = f"你已经看见了自己的「{mood_label}」。下一步只需要足够小。"

        return {
            "mood": mood_key,
            "intensity": intensity,
            "summary": summary,
            "options": [
                {
                    "type": "practice",
                    "title": practice["title"],
                    "description": practice["description"],
                    "content_id": practice["content_id"],
                    "duration_seconds": practice["duration_seconds"],
                },
                {
                    "type": "chat",
                    "title": "把刚才的感受接着说",
                    "description": "带着这次情绪记录继续聊，不需要重新解释一遍。",
                    "prompt": (
                        f"我刚记录下自己感到{mood_label}，强度是"
                        f"{intensity}/10。"
                        + (f"我还写下了：{note.strip()[:300]}" if note.strip() else "")
                        + "先陪我把这一刻说清楚。"
                    ),
                    "conversation_mode": "listen",
                },
                {
                    "type": "safety_plan",
                    "title": "查看安心计划" if has_safety_plan else "准备一份安心计划",
                    "description": (
                        "看看自己提前写下的信号和应对步骤。"
                        if has_safety_plan
                        else "提前写下难熬时可以做什么，下次会更容易行动。"
                    ),
                    "available": has_safety_plan,
                },
            ],
            "privacy_note": (
                "建议来自你刚刚记录的情绪和你自己反馈过的练习，"
                "不构成诊断，也不要求你执行。"
            ),
        }

    def practice_effects(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            rows = (
                db.db.query(SelfHelpPracticeRecord)
                .filter(SelfHelpPracticeRecord.user_id == user_id)
                .order_by(SelfHelpPracticeRecord.created_at.desc())
                .limit(300)
                .all()
            )
        grouped = defaultdict(list)
        for row in rows:
            grouped[row.content_id].append(row)
        effects = []
        for content_id, items in grouped.items():
            ratings = [item.rating for item in items if item.rating is not None]
            helpful = [item for item in items if item.helpful]
            effects.append(
                {
                    "content_id": content_id,
                    "practice_count": len(items),
                    "average_rating": round(sum(ratings) / len(ratings), 1)
                    if ratings
                    else None,
                    "helpful_rate": round(len(helpful) / max(1, len(items)), 3),
                    "last_practiced_at": items[0].created_at.isoformat()
                    if items[0].created_at
                    else None,
                }
            )
        effects.sort(
            key=lambda item: (
                item["average_rating"] or 0,
                item["helpful_rate"],
            ),
            reverse=True,
        )
        return {"effects": effects, "total_practices": len(rows)}

    def weekly_helpful_review(self, user_id: str) -> Dict[str, Any]:
        end = datetime.utcnow()
        start = end - timedelta(days=7)
        with DatabaseManager() as db:
            practices = (
                db.db.query(SelfHelpPracticeRecord)
                .filter(
                    SelfHelpPracticeRecord.user_id == user_id,
                    SelfHelpPracticeRecord.created_at >= start,
                )
                .all()
            )
            feedback = (
                db.db.query(UserFeedback)
                .filter(
                    UserFeedback.user_id == user_id,
                    UserFeedback.created_at >= start,
                )
                .all()
            )
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= start,
                )
                .all()
            )
            completed_plans = (
                db.db.query(GrowthPlan)
                .filter(
                    GrowthPlan.user_id == user_id,
                    GrowthPlan.completed_at >= start,
                )
                .count()
            )
            positive_recommendations = (
                db.db.query(RecommendationFeedback)
                .filter(
                    RecommendationFeedback.user_id == user_id,
                    RecommendationFeedback.created_at >= start,
                    RecommendationFeedback.signal == "helpful",
                )
                .count()
            )

        grouped = defaultdict(list)
        for row in practices:
            grouped[row.content_id].append(row)
        practice_items = []
        for content_id, rows in grouped.items():
            ratings = [item.rating for item in rows if item.rating is not None]
            helpful = [item for item in rows if item.helpful]
            practice_items.append(
                {
                    "content_id": content_id,
                    "practice_count": len(rows),
                    "average_rating": (
                        round(sum(ratings) / len(ratings), 1)
                        if ratings
                        else None
                    ),
                    "helpful_rate": round(
                        len(helpful) / max(1, len(rows)),
                        3,
                    ),
                }
            )
        practice_items.sort(
            key=lambda item: (
                item["average_rating"] or 0,
                item["helpful_rate"],
                item["practice_count"],
            ),
            reverse=True,
        )
        helpful_feedback = [
            item
            for item in feedback
            if item.feedback_type in {"helpful", "felt_heard"}
            or int(item.rating or 0) >= 4
        ]
        return {
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
            "practices": practice_items[:8],
            "helpful_feedback_count": len(helpful_feedback),
            "checkins": len(checkins),
            "completed_plans": completed_plans,
            "positive_recommendations": positive_recommendations,
            "privacy_note": (
                "这里只展示你自己记录和反馈过的效果。"
                "相关不代表因果，也不是诊断；是否继续保留由你决定。"
            ),
        }

    def app_lock_status(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(UserAppLockSetting)
                .filter(UserAppLockSetting.user_id == user_id)
                .first()
            )
        return {
            "enabled": bool(row.enabled) if row else False,
            "biometric_enabled": bool(row.biometric_enabled) if row else False,
            "has_pin": bool(row and row.pin_hash),
            "auto_lock_minutes": int(row.auto_lock_minutes or 5) if row else 5,
        }

    def configure_app_lock(
        self,
        user_id: str,
        *,
        enabled: bool,
        pin: str,
        biometric_enabled: bool,
        auto_lock_minutes: int,
        current_pin: str = "",
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            row = (
                db.db.query(UserAppLockSetting)
                .filter(UserAppLockSetting.user_id == user_id)
                .first()
            )
            if not row:
                row = UserAppLockSetting(user_id=user_id)
                db.db.add(row)
            changing_pin = bool(pin)
            disabling_lock = bool(row.enabled) and not enabled
            if row.pin_hash and (changing_pin or disabling_lock) and not (
                current_pin and verify_password(current_pin, row.pin_hash)
            ):
                raise PermissionError("当前应用锁 PIN 不正确")
            if pin:
                row.pin_hash = hash_password(pin)
            if enabled and not row.pin_hash:
                raise ValueError("启用应用锁前必须设置 PIN")
            row.enabled = enabled
            row.biometric_enabled = biometric_enabled
            row.auto_lock_minutes = max(1, min(auto_lock_minutes, 120))
            row.updated_at = datetime.utcnow()
            db.db.commit()
        return self.app_lock_status(user_id)

    def verify_app_lock(self, user_id: str, pin: str) -> bool:
        with DatabaseManager() as db:
            row = (
                db.db.query(UserAppLockSetting)
                .filter(UserAppLockSetting.user_id == user_id)
                .first()
            )
        return bool(row and row.pin_hash and verify_password(pin, row.pin_hash))

    def reset_app_lock(self, user_id: str) -> None:
        """Disable the lock after the caller independently verifies identity."""
        with DatabaseManager() as db:
            row = (
                db.db.query(UserAppLockSetting)
                .filter(UserAppLockSetting.user_id == user_id)
                .first()
            )
            if not row:
                return
            row.enabled = False
            row.pin_hash = None
            row.biometric_enabled = False
            row.updated_at = datetime.utcnow()
            db.db.commit()

    def export_encrypted_backup(self, user_id: str, password: str) -> Dict[str, Any]:
        snapshot = privacy_service.export_user_data(user_id)
        snapshot["personal_product"] = {
            "safety_plan": self.get_safety_plan(user_id),
            "trusted_contacts": self.list_contacts(user_id),
            "memory_summaries": self.list_memory_summaries(user_id),
            "favorites": self.list_favorites(user_id),
            "timeline": self._timeline_for_backup(user_id),
            "message_metadata": self._message_metadata_for_backup(user_id),
        }
        return self._encrypt_snapshot(snapshot, password)

    def restore_encrypted_backup(
        self,
        user_id: str,
        envelope: Dict[str, Any],
        password: str,
    ) -> Dict[str, Any]:
        snapshot = self._decrypt_envelope(envelope, password)
        restored = self._restore_snapshot(user_id, snapshot)
        return {"restored": True, **restored}

    @staticmethod
    def _derive_key(password: str, salt: bytes):
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=260000,
        )
        return kdf.derive(password.encode("utf-8"))

    @classmethod
    def _encrypt_snapshot(
        cls,
        snapshot: Dict[str, Any],
        password: str,
    ) -> Dict[str, Any]:
        """Encrypt an export snapshot with a password-derived AES-GCM key."""
        plaintext = json.dumps(snapshot, ensure_ascii=False).encode("utf-8")
        salt = os.urandom(16)
        nonce = os.urandom(12)
        key = cls._derive_key(password, salt)
        ciphertext = AESGCM(key).encrypt(nonce, plaintext, b"xinyu-backup-v1")
        return {
            "format": "xinyu-encrypted-backup",
            "version": 1,
            "kdf": "PBKDF2-HMAC-SHA256",
            "iterations": 260000,
            "salt": base64.b64encode(salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
            "created_at": datetime.utcnow().isoformat(),
        }

    @classmethod
    def _decrypt_envelope(
        cls,
        envelope: Dict[str, Any],
        password: str,
    ) -> Dict[str, Any]:
        """Validate and decrypt a backup envelope before any database writes."""
        if not isinstance(envelope, dict) or envelope.get(
            "format"
        ) != "xinyu-encrypted-backup":
            raise ValueError("备份格式不正确")
        if envelope.get("version") != 1 or envelope.get(
            "kdf"
        ) != "PBKDF2-HMAC-SHA256":
            raise ValueError("不支持的备份版本")
        try:
            salt = base64.b64decode(envelope["salt"], validate=True)
            nonce = base64.b64decode(envelope["nonce"], validate=True)
            ciphertext = base64.b64decode(
                envelope["ciphertext"],
                validate=True,
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError("备份文件缺少必要字段或已损坏") from exc
        if len(salt) != 16 or len(nonce) != 12:
            raise ValueError("备份文件参数无效")
        key = cls._derive_key(password, salt)
        try:
            plaintext = AESGCM(key).decrypt(
                nonce,
                ciphertext,
                b"xinyu-backup-v1",
            )
        except Exception as exc:
            raise ValueError("备份密码不正确或文件已损坏") from exc
        try:
            snapshot = json.loads(plaintext.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("备份内容已损坏") from exc
        if not isinstance(snapshot, dict):
            raise ValueError("备份内容格式不正确")
        return snapshot

    def _restore_snapshot(self, user_id: str, snapshot: Dict[str, Any]):
        counts = Counter()
        personal = snapshot.get("personal_product", {})
        metadata_by_message = personal.get("message_metadata", {})
        with DatabaseManager() as db:
            requested_session_ids = [
                item.get("session_id")
                for item in snapshot.get("sessions", [])
                if item.get("session_id")
            ]
            existing_sessions = {
                row.session_id: row
                for row in (
                    db.db.query(ChatSession)
                    .filter(ChatSession.session_id.in_(requested_session_ids))
                    .all()
                    if requested_session_ids
                    else []
                )
            }
            session_id_map = {}
            newly_created_sessions = set()
            for item in snapshot.get("sessions", []):
                original_id = item.get("session_id")
                if not original_id:
                    continue
                existing = existing_sessions.get(original_id)
                if existing:
                    session_id_map[original_id] = original_id
                    if existing.user_id == user_id:
                        continue
                    target_id = f"session_{uuid.uuid4().hex}"
                else:
                    target_id = original_id
                db.db.add(
                    ChatSession(
                        session_id=target_id,
                        user_id=user_id,
                        title=item.get("title"),
                        created_at=self._parse_dt(item.get("created_at"))
                        or datetime.utcnow(),
                        updated_at=self._parse_dt(item.get("updated_at"))
                        or datetime.utcnow(),
                    )
                )
                session_id_map[original_id] = target_id
                newly_created_sessions.add(target_id)
                counts["sessions"] += 1
            for item in snapshot.get("messages", []):
                target_session_id = session_id_map.get(item.get("session_id"))
                if target_session_id not in newly_created_sessions:
                    continue
                original_id = str(item.get("id"))
                db.db.add(
                    ChatMessage(
                        session_id=target_session_id,
                        user_id=user_id,
                        role=item.get("role"),
                        content=item.get("content", ""),
                        emotion=item.get("emotion"),
                        emotion_intensity=item.get("emotion_intensity"),
                        metadata_json=metadata_by_message.get(original_id),
                        created_at=self._parse_dt(item.get("created_at"))
                        or datetime.utcnow(),
                    )
                )
                counts["messages"] += 1
            db.db.commit()

            requested_plan_ids = [
                item.get("plan_id")
                for item in snapshot.get("growth_plans", [])
                if item.get("plan_id")
            ]
            existing_plans = {
                row.plan_id: row
                for row in (
                    db.db.query(GrowthPlan)
                    .filter(GrowthPlan.plan_id.in_(requested_plan_ids))
                    .all()
                    if requested_plan_ids
                    else []
                )
            }
            plan_id_map = {}
            newly_created_plans = set()
            for item in snapshot.get("growth_plans", []):
                original_id = item.get("plan_id")
                if not original_id:
                    continue
                existing = existing_plans.get(original_id)
                if existing:
                    plan_id_map[original_id] = original_id
                    if existing.user_id == user_id:
                        continue
                    target_id = f"plan_{uuid.uuid4().hex}"
                else:
                    target_id = original_id
                db.db.add(
                    GrowthPlan(
                        plan_id=target_id,
                        user_id=user_id,
                        title=item.get("title") or "恢复计划",
                        goal=item.get("goal"),
                        motivation=item.get("motivation"),
                        status=item.get("status") or "active",
                        target_date=self._parse_dt(item.get("target_date")),
                        weekly_target=int(item.get("weekly_target") or 3),
                        created_at=self._parse_dt(item.get("created_at"))
                        or datetime.utcnow(),
                        updated_at=self._parse_dt(item.get("updated_at"))
                        or datetime.utcnow(),
                    )
                )
                plan_id_map[original_id] = target_id
                newly_created_plans.add(target_id)
                counts["growth_plans"] += 1
            for item in snapshot.get("growth_checkins", []):
                target_plan_id = plan_id_map.get(item.get("plan_id"))
                if target_plan_id not in newly_created_plans:
                    continue
                checkin_date = self._parse_dt(item.get("checkin_date"))
                if not checkin_date or db.db.query(GrowthPlanCheckin).filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.plan_id == target_plan_id,
                    GrowthPlanCheckin.checkin_date == checkin_date,
                ).first():
                    continue
                db.db.add(
                    GrowthPlanCheckin(
                        checkin_id=f"checkin_{uuid.uuid4().hex}",
                        user_id=user_id,
                        plan_id=target_plan_id,
                        progress=int(item.get("progress") or 0),
                        mood=item.get("mood"),
                        note=encrypt_sensitive_field(item.get("note") or ""),
                        checkin_date=checkin_date,
                    )
                )
                counts["growth_checkins"] += 1
            for item in snapshot.get("mood_journal", []):
                created_at = self._parse_dt(item.get("created_at")) or datetime.utcnow()
                if db.db.query(MoodJournalEntry).filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at == created_at,
                    MoodJournalEntry.mood == item.get("mood"),
                ).first():
                    continue
                db.db.add(
                    MoodJournalEntry(
                        entry_id=f"journal_{uuid.uuid4().hex}",
                        user_id=user_id,
                        mood=item.get("mood"),
                        intensity=int(item.get("intensity") or 5),
                        note=encrypt_sensitive_field(item.get("note") or ""),
                        tags=json.dumps(item.get("tags") or [], ensure_ascii=False),
                        created_at=created_at,
                    )
                )
                counts["mood_journal"] += 1
            db.db.commit()

            existing_memories = {
                row.memory_id
                for row in db.db.query(MemoryItem)
                .filter(MemoryItem.user_id == user_id)
                .all()
            }

        memory_items = snapshot.get("memories", [])
        memory_manager = MemoryManager() if memory_items else None
        for item in memory_items:
            original_id = item.get("memory_id")
            if not original_id or original_id in existing_memories:
                continue
            stored = memory_manager.store_memory(
                user_id,
                item.get("session_id") or "restored_backup",
                {
                    "content": item.get("content") or "",
                    "summary": item.get("summary") or "",
                    "type": item.get("type") or "other",
                    "emotion": item.get("emotion") or "neutral",
                    "intensity": 5.0,
                    "importance": float(item.get("importance") or 0.5),
                    "timestamp": item.get("created_at")
                    or datetime.utcnow().isoformat(),
                    "extraction_method": "encrypted_backup_restore",
                },
            )
            if not stored or not stored.get("id"):
                continue
            with DatabaseManager() as db:
                db.db.add(
                    MemoryItem(
                        memory_id=stored["id"],
                        user_id=user_id,
                        session_id=item.get("session_id") or "restored_backup",
                        content=item.get("content") or "",
                        summary=item.get("summary") or "",
                        memory_type=item.get("type") or "other",
                        emotion=item.get("emotion"),
                        importance=float(item.get("importance") or 0.5),
                        extraction_method="encrypted_backup_restore",
                        is_active=True,
                        user_confirmed=False,
                        sensitivity="normal",
                        created_at=self._parse_dt(item.get("created_at"))
                        or datetime.utcnow(),
                    )
                )
                db.db.commit()
            counts["memories"] += 1

        safety = personal.get("safety_plan")
        if safety:
            self.update_safety_plan(
                user_id,
                warning_signs=safety.get("warning_signs", []),
                coping_steps=safety.get("coping_steps", []),
                safe_environment=safety.get("safe_environment", ""),
                professional_contacts=safety.get("professional_contacts", []),
            )
            counts["safety_plan"] += 1
        for contact in personal.get("trusted_contacts", []):
            if self._restore_contact(user_id, contact):
                counts["trusted_contacts"] += 1
        for summary in personal.get("memory_summaries", []):
            if self._restore_memory_summary(user_id, summary):
                counts["memory_summaries"] += 1
        for favorite in personal.get("favorites", []):
            self.toggle_favorite(
                user_id,
                resource_type=favorite.get("resource_type", "other"),
                resource_id=favorite.get("resource_id", ""),
                title=favorite.get("title", ""),
                summary=favorite.get("summary", ""),
                favorite=True,
            )
            counts["favorites"] += 1
        for event in personal.get("timeline", []):
            with DatabaseManager() as db:
                existing = db.db.query(GrowthTimelineEvent).filter(
                    GrowthTimelineEvent.event_id == event.get("event_id")
                ).first()
                if existing:
                    if existing.user_id == user_id:
                        continue
                    event_id = f"timeline_{uuid.uuid4().hex}"
                else:
                    event_id = event.get("event_id") or (
                        f"timeline_{uuid.uuid4().hex}"
                    )
                db.db.add(
                    GrowthTimelineEvent(
                        event_id=event_id,
                        user_id=user_id,
                        title=event.get("title", "恢复事件")[:200],
                        description=encrypt_sensitive_field(
                            event.get("description", "")[:5000]
                        ),
                        event_type=event.get("event_type", "event"),
                        tags=json.dumps(event.get("tags", []), ensure_ascii=False),
                        event_date=self._parse_dt(event.get("event_date"))
                        or datetime.utcnow(),
                    )
                )
                db.db.commit()
            counts["timeline"] += 1
        return dict(counts)

    @staticmethod
    def _timeline_for_backup(user_id: str):
        from backend.services.personal_growth_workspace_service import (
            personal_growth_workspace_service,
        )

        return personal_growth_workspace_service.list_timeline(user_id, limit=500)

    @staticmethod
    def _message_metadata_for_backup(user_id: str):
        with DatabaseManager() as db:
            rows = (
                db.db.query(ChatMessage)
                .filter(ChatMessage.user_id == user_id)
                .limit(5000)
                .all()
            )
            return {
                str(row.id): row.metadata_json
                for row in rows
                if row.metadata_json
            }

    @staticmethod
    def _search_result(kind, resource_id, title, snippet, date, **extra):
        return {
            "type": kind,
            "resource_id": resource_id,
            "title": title,
            "snippet": snippet[:260],
            "date": date.isoformat() if date else None,
            **extra,
        }

    @staticmethod
    def _serialize_contact(row):
        return {
            "contact_id": row.contact_id,
            "name": row.name,
            "relationship": row.relationship,
            "email": decrypt_sensitive_field(row.email) or "",
            "phone": decrypt_sensitive_field(row.phone) or "",
            "consent_confirmed": bool(row.consent_confirmed),
            "enabled": bool(row.enabled),
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }

    @staticmethod
    def _serialize_memory_summary(row):
        return {
            "summary_id": row.summary_id,
            "title": row.title,
            "summary": decrypt_sensitive_field(row.summary) or "",
            "tags": _json_list(row.tags),
            "source_memory_ids": _json_list(row.source_memory_ids),
            "user_confirmed": bool(row.user_confirmed),
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }

    @staticmethod
    def _default_safety_plan():
        return {
            "warning_signs": [],
            "coping_steps": [],
            "safe_environment": "",
            "professional_contacts": [],
            "updated_at": None,
        }

    @staticmethod
    def _parse_dt(value):
        if not value:
            return None
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).replace(
            tzinfo=None
        )


personal_product_service = PersonalProductService()
