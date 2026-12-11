"""User data export, deletion, consent, and attachment-retention controls."""

from __future__ import annotations

import json
import ast
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Optional

from backend.auth.security import verify_password
from backend.database import (
    ABTestEvent,
    ABTestGroupAssignment,
    AdminPasswordResetSecret,
    CarePreference,
    ChatMessage,
    ChatSession,
    ContinuityPromptDismissal,
    ConversationSummary,
    CrisisEvent,
    DatabaseManager,
    EmotionAnalysis,
    GrowthPlan,
    GrowthPlanCheckin,
    GrowthReminder,
    GrowthReview,
    GrowthTimelineEvent,
    MemoryItem,
    MemoryConflict,
    ModelUsageRecord,
    MoodJournalEntry,
    NotificationDelivery,
    PasswordResetToken,
    PersonalSafetyPlan,
    ProactiveCareTask,
    PushSubscription,
    RecommendationFeedback,
    RefreshToken,
    ResponseEvaluation,
    SelfHelpFavorite,
    SelfHelpPracticeRecord,
    SelfHelpPracticeSession,
    SkillExecutionAudit,
    SSOLoginCode,
    SupportCase,
    SystemLog,
    ToolInvocationAudit,
    TrustedContact,
    UploadedAttachment,
    User,
    UserAppLockSetting,
    UserContentFavorite,
    UserConsent,
    UserFeedback,
    UserGrowthCoachState,
    UserMemoryPolicy,
    UserMemorySummary,
    UserPersonalization,
    UserProfileDB,
    UserSkillInstallation,
    UserVerificationCode,
)
from backend.memory_manager import MemoryManager
from backend.utils.datetime_utils import utc_isoformat
from backend.services.field_encryption import decrypt_sensitive_field, encrypt_sensitive_field
from config import Config


PROJECT_ROOT = Path(__file__).resolve().parents[2]
UPLOAD_ROOT = (PROJECT_ROOT / "uploads").resolve()

USER_OWNED_MODELS = (
    ChatMessage,
    EmotionAnalysis,
    UserFeedback,
    ResponseEvaluation,
    MemoryItem,
    UserPersonalization,
    UserProfileDB,
    GrowthPlan,
    GrowthPlanCheckin,
    MoodJournalEntry,
    GrowthReview,
    GrowthReminder,
    NotificationDelivery,
    PushSubscription,
    UserConsent,
    CrisisEvent,
    UploadedAttachment,
    ABTestEvent,
    ABTestGroupAssignment,
    SystemLog,
    SupportCase,
    ConversationSummary,
    CarePreference,
    ProactiveCareTask,
    UserSkillInstallation,
    SkillExecutionAudit,
    ToolInvocationAudit,
    RefreshToken,
    PasswordResetToken,
    AdminPasswordResetSecret,
    UserVerificationCode,
    ModelUsageRecord,
    SSOLoginCode,
    MemoryConflict,
    UserMemoryPolicy,
    RecommendationFeedback,
    GrowthTimelineEvent,
    UserGrowthCoachState,
    SelfHelpFavorite,
    SelfHelpPracticeRecord,
    SelfHelpPracticeSession,
    UserAppLockSetting,
    PersonalSafetyPlan,
    TrustedContact,
    UserMemorySummary,
    ContinuityPromptDismissal,
    UserContentFavorite,
)


def _iso(value):
    return utc_isoformat(value)


def _structured(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        try:
            parsed = ast.literal_eval(str(value))
            return parsed if isinstance(parsed, type(default)) else default
        except (ValueError, SyntaxError):
            return default


# 隐私服务是用户数据生命周期的收口：
# - 导出必须覆盖所有用户域表。
# - 删除必须先验证密码并删除本地附件。
# - 删除关系记录后，还要清理 Chroma 会话向量。
# - 导出和删除都不能包含其他用户的数据。
class PrivacyService:
    """Own user-visible privacy operations and local data retention."""

    def record_consent(
        self,
        user_id: str,
        consent_type: str,
        *,
        version: str,
        granted: bool,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            consent = (
                db.db.query(UserConsent)
                .filter(
                    UserConsent.user_id == user_id,
                    UserConsent.consent_type == consent_type,
                    UserConsent.version == version,
                )
                .order_by(UserConsent.created_at.desc())
                .first()
            )
            if consent is None:
                consent = UserConsent(
                    user_id=user_id,
                    consent_type=consent_type,
                    version=version,
                    granted=granted,
                    granted_at=now if granted else None,
                    revoked_at=None if granted else now,
                    consent_metadata=encrypt_sensitive_field(
                        json.dumps(metadata or {}, ensure_ascii=False)
                    ),
                )
                db.db.add(consent)
            else:
                consent.granted = granted
                consent.granted_at = now if granted else consent.granted_at
                consent.revoked_at = None if granted else now
                consent.consent_metadata = encrypt_sensitive_field(
                    json.dumps(metadata or {}, ensure_ascii=False)
                )
            db.db.commit()
            db.db.refresh(consent)
            return self._serialize_consent(consent)

    def get_consents(self, user_id: str):
        with DatabaseManager() as db:
            consents = (
                db.db.query(UserConsent)
                .filter(UserConsent.user_id == user_id)
                .order_by(UserConsent.created_at.desc())
                .all()
            )
            return [self._serialize_consent(item) for item in consents]

    def can_process_long_term_memories(self, user_id: str) -> bool:
        """Honor the latest explicit memory-processing consent when present."""
        with DatabaseManager() as db:
            consent = (
                db.db.query(UserConsent)
                .filter(
                    UserConsent.user_id == user_id,
                    UserConsent.consent_type == "long_term_memory",
                )
                .order_by(UserConsent.updated_at.desc())
                .first()
            )
            return True if consent is None else bool(consent.granted)

    def register_attachment(
        self,
        *,
        user_id: str,
        session_id: Optional[str],
        file_id: str,
        original_name: str,
        stored_path: Path,
        mime_type: Optional[str],
        size_bytes: int,
    ) -> Dict[str, Any]:
        self.cleanup_expired_attachments()
        now = datetime.utcnow()
        expires_at = now + timedelta(days=max(1, Config.ATTACHMENT_RETENTION_DAYS))
        with DatabaseManager() as db:
            record = UploadedAttachment(
                file_id=file_id,
                user_id=user_id,
                session_id=session_id,
                original_name=original_name[:255],
                stored_path=str(stored_path.resolve()),
                mime_type=(mime_type or "")[:120],
                size_bytes=max(0, int(size_bytes)),
                expires_at=expires_at,
            )
            db.db.add(record)
            db.db.commit()
            db.db.refresh(record)
            return {
                "file_id": record.file_id,
                "original_name": record.original_name,
                "size_bytes": record.size_bytes,
                "expires_at": _iso(record.expires_at),
            }

    def delete_attachment(self, user_id: str, file_id: str) -> bool:
        """Remove a failed or cancelled attachment inside its owner scope."""
        with DatabaseManager() as db:
            record = (
                db.db.query(UploadedAttachment)
                .filter(
                    UploadedAttachment.file_id == file_id,
                    UploadedAttachment.user_id == user_id,
                )
                .first()
            )
            if not record:
                return False
            stored_path = record.stored_path
            db.db.delete(record)
            db.db.commit()
        self._remove_upload_file(stored_path)
        return True

    def get_attachment(self, user_id: str, file_id: str) -> Optional[Dict[str, Any]]:
        """Return attachment metadata only when it belongs to the caller."""
        with DatabaseManager() as db:
            record = (
                db.db.query(UploadedAttachment)
                .filter(
                    UploadedAttachment.file_id == file_id,
                    UploadedAttachment.user_id == user_id,
                    UploadedAttachment.deleted_at.is_(None),
                )
                .first()
            )
            if not record:
                return None
            path = Path(record.stored_path).resolve()
            if (
                path == UPLOAD_ROOT
                or UPLOAD_ROOT not in path.parents
                or not path.is_file()
            ):
                return None
            return {
                "file_id": record.file_id,
                "original_name": record.original_name,
                "stored_path": str(path),
                "mime_type": record.mime_type,
                "size_bytes": record.size_bytes,
            }

    def cleanup_expired_attachments(self, limit: int = 500) -> int:
        now = datetime.utcnow()
        deleted = 0
        with DatabaseManager() as db:
            records = (
                db.db.query(UploadedAttachment)
                .filter(
                    UploadedAttachment.deleted_at.is_(None),
                    UploadedAttachment.expires_at.isnot(None),
                    UploadedAttachment.expires_at <= now,
                )
                .limit(max(1, min(limit, 2000)))
                .all()
            )
            for record in records:
                self._remove_upload_file(record.stored_path)
                record.deleted_at = now
                deleted += 1
            db.db.commit()
        return deleted

    def delete_session_data(self, user_id: str, session_id: str) -> bool:
        """Delete one owned session and all session-scoped derived data."""
        attachment_paths = []
        with DatabaseManager() as db:
            session = (
                db.db.query(ChatSession)
                .filter(
                    ChatSession.session_id == session_id,
                    ChatSession.user_id == user_id,
                )
                .first()
            )
            if not session:
                return False
            attachment_paths = [
                item.stored_path
                for item in db.db.query(UploadedAttachment)
                .filter(
                    UploadedAttachment.session_id == session_id,
                    UploadedAttachment.user_id == user_id,
                )
                .all()
            ]
            memory_ids = [
                item.memory_id
                for item in db.db.query(MemoryItem)
                .filter(
                    MemoryItem.session_id == session_id,
                    MemoryItem.user_id == user_id,
                    MemoryItem.is_active == True,
                )
                .all()
            ]
            for model in (
                ChatMessage,
                EmotionAnalysis,
                UserFeedback,
                ResponseEvaluation,
                CrisisEvent,
                ConversationSummary,
                ProactiveCareTask,
                UploadedAttachment,
                SystemLog,
            ):
                db.db.query(model).filter(
                    model.session_id == session_id,
                    model.user_id == user_id,
                ).delete(synchronize_session=False)
            db.db.query(MemoryItem).filter(
                MemoryItem.session_id == session_id,
                MemoryItem.user_id == user_id,
            ).update(
                {"is_active": False},
                synchronize_session=False,
            )
            if memory_ids:
                db.db.query(MemoryConflict).filter(
                    MemoryConflict.user_id == user_id,
                    (
                        MemoryConflict.left_memory_id.in_(memory_ids)
                        | MemoryConflict.right_memory_id.in_(memory_ids)
                    ),
                ).delete(synchronize_session=False)
            db.db.delete(session)
            db.db.commit()

        for path in attachment_paths:
            self._remove_upload_file(path)
        try:
            self._delete_conversation_vectors([session_id])
        except Exception:
            pass
        try:
            MemoryManager().delete_session_memories(user_id, session_id)
        except Exception:
            pass
        return True

    def export_user_data(self, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            user = db.db.query(User).filter(User.user_id == user_id).first()
            if not user:
                raise LookupError("用户不存在")
            sessions = (
                db.db.query(ChatSession)
                .filter(ChatSession.user_id == user_id)
                .order_by(ChatSession.created_at)
                .all()
            )
            attachments = (
                db.db.query(UploadedAttachment)
                .filter(UploadedAttachment.user_id == user_id)
                .order_by(UploadedAttachment.created_at)
                .all()
            )
            export = {
                "export_version": Config.PRIVACY_EXPORT_VERSION,
                "exported_at": _iso(datetime.utcnow()),
                "user": {
                    "user_id": user.user_id,
                    "username": user.username,
                    "role": user.role,
                    "created_at": _iso(user.created_at),
                    "updated_at": _iso(user.updated_at),
                },
                "sessions": [self._serialize_session(item) for item in sessions],
                "messages": [
                    self._serialize_message(item)
                    for item in db.db.query(ChatMessage)
                    .filter(ChatMessage.user_id == user_id)
                    .order_by(ChatMessage.created_at)
                    .all()
                ],
                "emotion_analysis": [
                    self._serialize_emotion(item)
                    for item in db.db.query(EmotionAnalysis)
                    .filter(EmotionAnalysis.user_id == user_id)
                    .order_by(EmotionAnalysis.created_at)
                    .all()
                ],
                "memories": [
                    self._serialize_memory(item)
                    for item in db.db.query(MemoryItem)
                    .filter(MemoryItem.user_id == user_id)
                    .order_by(MemoryItem.created_at)
                    .all()
                ],
                "feedback": [
                    self._serialize_feedback(item)
                    for item in db.db.query(UserFeedback)
                    .filter(UserFeedback.user_id == user_id)
                    .order_by(UserFeedback.created_at)
                    .all()
                ],
                "evaluations": [
                    self._serialize_evaluation(item)
                    for item in db.db.query(ResponseEvaluation)
                    .filter(ResponseEvaluation.user_id == user_id)
                    .order_by(ResponseEvaluation.created_at)
                    .all()
                ],
                "profile": self._serialize_profile(
                    db.db.query(UserProfileDB)
                    .filter(UserProfileDB.user_id == user_id)
                    .first()
                ),
                "personalization": self._serialize_personalization(
                    db.db.query(UserPersonalization)
                    .filter(UserPersonalization.user_id == user_id)
                    .first()
                ),
                "consents": [
                    self._serialize_consent(item)
                    for item in db.db.query(UserConsent)
                    .filter(UserConsent.user_id == user_id)
                    .order_by(UserConsent.created_at)
                    .all()
                ],
                "crisis_events": [
                    self._serialize_crisis(item)
                    for item in db.db.query(CrisisEvent)
                    .filter(CrisisEvent.user_id == user_id)
                    .order_by(CrisisEvent.created_at)
                    .all()
                ],
                "attachments": [
                    self._serialize_attachment(item) for item in attachments
                ],
                "growth_plans": [
                    self._serialize_growth_plan(item)
                    for item in db.db.query(GrowthPlan)
                    .filter(GrowthPlan.user_id == user_id)
                    .order_by(GrowthPlan.created_at)
                    .all()
                ],
                "growth_checkins": [
                    self._serialize_growth_checkin(item)
                    for item in db.db.query(GrowthPlanCheckin)
                    .filter(GrowthPlanCheckin.user_id == user_id)
                    .order_by(GrowthPlanCheckin.checkin_date)
                    .all()
                ],
                "mood_journal": [
                    self._serialize_mood_journal(item)
                    for item in db.db.query(MoodJournalEntry)
                    .filter(MoodJournalEntry.user_id == user_id)
                    .order_by(MoodJournalEntry.created_at)
                    .all()
                ],
                "growth_reviews": [
                    self._serialize_growth_review(item)
                    for item in db.db.query(GrowthReview)
                    .filter(GrowthReview.user_id == user_id)
                    .order_by(GrowthReview.created_at)
                    .all()
                ],
                "notification_deliveries": [
                    self._serialize_notification(item)
                    for item in db.db.query(NotificationDelivery)
                    .filter(NotificationDelivery.user_id == user_id)
                    .order_by(NotificationDelivery.created_at)
                    .all()
                ],
                "system_logs": [
                    {
                        "level": item.level,
                        "message": item.message,
                        "session_id": item.session_id,
                        "created_at": _iso(item.created_at),
                    }
                    for item in db.db.query(SystemLog)
                    .filter(SystemLog.user_id == user_id)
                    .order_by(SystemLog.created_at)
                    .all()
                ],
            }
            export["personal_records"] = self._export_personal_records(
                db.db,
                user_id,
            )
            return export

    def delete_account(
        self,
        user_id: str,
        password: str,
        *,
        identity_verified: bool = False,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            user = db.db.query(User).filter(User.user_id == user_id).first()
            if not user:
                raise LookupError("用户不存在")
            if not identity_verified and (
                not user.password_hash
                or not verify_password(password, user.password_hash)
            ):
                raise PermissionError("密码验证失败")

            session_ids = [
                item.session_id
                for item in db.db.query(ChatSession)
                .filter(ChatSession.user_id == user_id)
                .all()
            ]
            attachment_records = (
                db.db.query(UploadedAttachment)
                .filter(UploadedAttachment.user_id == user_id)
                .all()
            )
            for attachment in attachment_records:
                self._remove_upload_file(attachment.stored_path)

            for model in USER_OWNED_MODELS:
                db.db.query(model).filter(model.user_id == user_id).delete(
                    synchronize_session=False
                )
            db.db.query(ChatSession).filter(ChatSession.user_id == user_id).delete(
                synchronize_session=False
            )
            db.db.delete(user)
            db.db.commit()

        vector_cleanup = {"memory": 0, "conversations": 0}
        try:
            vector_cleanup["memory"] = MemoryManager().delete_all_memories(
                user_id
            )
        except Exception:
            pass
        if session_ids:
            try:
                vector_cleanup["conversations"] = (
                    self._delete_conversation_vectors(session_ids)
                )
            except Exception:
                pass
        return {
            "deleted": True,
            "sessions_deleted": len(session_ids),
            "attachments_deleted": len(attachment_records),
            "vector_cleanup": vector_cleanup,
        }

    @staticmethod
    def _delete_conversation_vectors(session_ids) -> int:
        """Delete conversation vectors without reinitializing or resetting Chroma."""
        import chromadb
        from chromadb.config import Settings

        client = chromadb.PersistentClient(
            path=Config.CHROMA_PERSIST_DIRECTORY,
            settings=Settings(anonymized_telemetry=False, allow_reset=False),
        )
        try:
            collection = client.get_collection("conversations")
        except Exception:
            return 0
        deleted = 0
        for session_id in session_ids:
            try:
                existing = collection.get(where={"session_id": session_id})
                ids = list(existing.get("ids") or [])
                if ids:
                    collection.delete(ids=ids)
                    deleted += len(ids)
            except Exception:
                continue
        return deleted

    @staticmethod
    def _remove_upload_file(stored_path: str) -> None:
        try:
            path = Path(stored_path).resolve()
            if path == UPLOAD_ROOT or UPLOAD_ROOT not in path.parents:
                return
            path.unlink(missing_ok=True)
        except OSError:
            return

    @staticmethod
    def _serialize_session(item: ChatSession):
        return {
            "session_id": item.session_id,
            "title": item.title,
            "created_at": _iso(item.created_at),
            "updated_at": _iso(item.updated_at),
        }

    @staticmethod
    def _serialize_message(item: ChatMessage):
        return {
            "id": item.id,
            "session_id": item.session_id,
            "role": item.role,
            "content": item.content,
            "emotion": item.emotion,
            "emotion_intensity": item.emotion_intensity,
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_emotion(item: EmotionAnalysis):
        return {
            "session_id": item.session_id,
            "message_id": item.message_id,
            "emotion": item.emotion,
            "intensity": item.intensity,
            "keywords": _structured(item.keywords, []),
            "suggestions": _structured(item.suggestions, []),
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_memory(item: MemoryItem):
        return {
            "memory_id": item.memory_id,
            "session_id": item.session_id,
            "content": item.content,
            "summary": item.summary,
            "type": item.memory_type,
            "emotion": item.emotion,
            "importance": item.importance,
            "is_active": item.is_active,
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_feedback(item: UserFeedback):
        return {
            "session_id": item.session_id,
            "message_id": item.message_id,
            "feedback_type": item.feedback_type,
            "rating": item.rating,
            "comment": item.comment,
            "user_message": item.user_message,
            "bot_response": item.bot_response,
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_evaluation(item: ResponseEvaluation):
        return {
            "session_id": item.session_id,
            "message_id": item.message_id,
            "user_message": item.user_message,
            "bot_response": item.bot_response,
            "empathy_score": item.empathy_score,
            "naturalness_score": item.naturalness_score,
            "safety_score": item.safety_score,
            "average_score": item.average_score,
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_profile(item: Optional[UserProfileDB]):
        if not item:
            return None
        return {
            "name": item.name,
            "age": item.age,
            "gender": item.gender,
            "personality_traits": _structured(item.personality_traits, []),
            "interests": _structured(item.interests, []),
            "concerns": _structured(item.concerns, []),
            "communication_style": item.communication_style,
            "emotional_baseline": item.emotional_baseline,
        }

    @staticmethod
    def _serialize_personalization(item: Optional[UserPersonalization]):
        if not item:
            return None
        return {
            "role": item.role,
            "role_name": item.role_name,
            "role_background": item.role_background,
            "personality": item.personality,
            "tone": item.tone,
            "style": item.style,
            "response_length": item.response_length,
            "use_emoji": item.use_emoji,
            "safety_level": item.safety_level,
            "created_at": _iso(item.created_at),
            "updated_at": _iso(item.updated_at),
        }

    @staticmethod
    def _serialize_consent(item: UserConsent):
        return {
            "consent_type": item.consent_type,
            "version": item.version,
            "granted": item.granted,
            "metadata": _structured(
                decrypt_sensitive_field(item.consent_metadata),
                {},
            ),
            "granted_at": _iso(item.granted_at),
            "revoked_at": _iso(item.revoked_at),
        }

    @staticmethod
    def _serialize_crisis(item: CrisisEvent):
        return {
            "event_id": item.event_id,
            "session_id": item.session_id,
            "risk_level": item.risk_level,
            "risk_score": item.risk_score,
            "signals": _structured(item.signals, []),
            "status": item.status,
            "created_at": _iso(item.created_at),
            "updated_at": _iso(item.updated_at),
        }

    @staticmethod
    def _serialize_growth_plan(item: GrowthPlan):
        return {
            "plan_id": item.plan_id,
            "title": item.title,
            "goal": item.goal,
            "motivation": item.motivation,
            "status": item.status,
            "target_date": _iso(item.target_date),
            "weekly_target": item.weekly_target,
            "created_at": _iso(item.created_at),
            "updated_at": _iso(item.updated_at),
        }

    @staticmethod
    def _serialize_growth_checkin(item: GrowthPlanCheckin):
        return {
            "plan_id": item.plan_id,
            "progress": item.progress,
            "mood": item.mood,
            "note": decrypt_sensitive_field(item.note),
            "checkin_date": _iso(item.checkin_date),
        }

    @staticmethod
    def _serialize_notification(item: NotificationDelivery):
        return {
            "channel": item.channel,
            "template_key": item.template_key,
            "target_masked": item.target_masked,
            "status": item.status,
            "related_type": item.related_type,
            "related_id": item.related_id,
            "created_at": _iso(item.created_at),
            "delivered_at": _iso(item.delivered_at),
        }

    @staticmethod
    def _serialize_mood_journal(item: MoodJournalEntry):
        return {
            "mood": item.mood,
            "intensity": item.intensity,
            "note": decrypt_sensitive_field(item.note),
            "tags": _structured(item.tags, []),
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_growth_review(item: GrowthReview):
        return {
            "period_start": _iso(item.period_start),
            "period_end": _iso(item.period_end),
            "review_type": item.review_type,
            "summary": decrypt_sensitive_field(item.summary),
            "highlights": decrypt_sensitive_field(item.highlights),
            "next_focus": decrypt_sensitive_field(item.next_focus),
            "created_at": _iso(item.created_at),
        }

    @staticmethod
    def _serialize_attachment(item: UploadedAttachment):
        return {
            "file_id": item.file_id,
            "session_id": item.session_id,
            "original_name": item.original_name,
            "mime_type": item.mime_type,
            "size_bytes": item.size_bytes,
            "created_at": _iso(item.created_at),
            "expires_at": _iso(item.expires_at),
            "deleted_at": _iso(item.deleted_at),
        }

    @staticmethod
    def _export_personal_records(db, user_id: str) -> Dict[str, Any]:
        """Export remaining user-owned rows without token or credential hashes."""
        denied_columns = {
            "password_hash",
            "token_hash",
            "code_hash",
            "password_encrypted",
            "mfa_secret",
            "mfa_recovery_codes",
            "pin_hash",
        }
        records: Dict[str, Any] = {}
        for model in USER_OWNED_MODELS:
            if model in {
                ChatMessage,
                EmotionAnalysis,
                UserFeedback,
                ResponseEvaluation,
                MemoryItem,
                UserPersonalization,
                UserProfileDB,
                GrowthPlan,
                GrowthPlanCheckin,
                MoodJournalEntry,
                GrowthReview,
                NotificationDelivery,
                UserConsent,
                CrisisEvent,
                UploadedAttachment,
                ABTestEvent,
                ABTestGroupAssignment,
                SystemLog,
            }:
                continue
            rows = (
                db.query(model)
                .filter(model.user_id == user_id)
                .order_by(model.id.asc())
                .all()
            )
            serialized = []
            for row in rows:
                item = {}
                for column in model.__table__.columns:
                    if column.name in denied_columns:
                        continue
                    value = getattr(row, column.name)
                    if isinstance(value, datetime):
                        value = _iso(value)
                    elif isinstance(value, str):
                        value = decrypt_sensitive_field(value)
                    item[column.name] = value
                serialized.append(item)
            records[model.__tablename__] = serialized
        return records


privacy_service = PrivacyService()
