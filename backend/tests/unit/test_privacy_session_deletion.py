"""Session deletion must remove derived relational and file data."""

from uuid import uuid4

from backend.database import (
    ChatMessage,
    ChatSession,
    ConversationSummary,
    DatabaseManager,
    EmotionAnalysis,
    ProactiveCareTask,
    ResponseEvaluation,
    UploadedAttachment,
    User,
    create_tables,
)
import backend.services.privacy_service as privacy_module


def test_session_deletion_removes_derived_rows_and_attachment(
    tmp_path,
    monkeypatch,
):
    create_tables()
    user_id = f"privacy-{uuid4().hex}"
    session_id = f"session-{uuid4().hex}"
    file_id = f"file-{uuid4().hex}"
    stored_path = tmp_path / "attachment.txt"
    stored_path.write_text("private attachment", encoding="utf-8")
    monkeypatch.setattr(privacy_module, "UPLOAD_ROOT", tmp_path.resolve())
    monkeypatch.setattr(
        privacy_module.privacy_service,
        "_delete_conversation_vectors",
        lambda _session_ids: 1,
    )

    class FakeMemoryManager:
        def delete_session_memories(self, _user_id, _session_id):
            return 1

    monkeypatch.setattr(privacy_module, "MemoryManager", FakeMemoryManager)

    with DatabaseManager() as db:
        db.db.add(
            User(
                user_id=user_id,
                username=user_id,
                password_hash="unused",
                role="user",
                is_active=True,
            )
        )
        db.db.add(ChatSession(session_id=session_id, user_id=user_id))
        db.db.add(
            ChatMessage(
                session_id=session_id,
                user_id=user_id,
                role="user",
                content="hello",
            )
        )
        db.db.add(
            EmotionAnalysis(
                session_id=session_id,
                user_id=user_id,
                emotion="sad",
                intensity=5,
            )
        )
        db.db.add(
            ResponseEvaluation(
                session_id=session_id,
                user_id=user_id,
                user_message="hello",
                bot_response="hi",
            )
        )
        db.db.add(
            ConversationSummary(
                session_id=session_id,
                user_id=user_id,
                summary="private",
            )
        )
        db.db.add(
            ProactiveCareTask(
                task_id=f"task-{uuid4().hex}",
                user_id=user_id,
                session_id=session_id,
            )
        )
        db.db.add(
            UploadedAttachment(
                file_id=file_id,
                user_id=user_id,
                session_id=session_id,
                original_name="attachment.txt",
                stored_path=str(stored_path),
                mime_type="text/plain",
                size_bytes=stored_path.stat().st_size,
            )
        )
        db.db.commit()

    assert privacy_module.privacy_service.delete_session_data(
        user_id,
        session_id,
    )
    assert not stored_path.exists()

    with DatabaseManager() as db:
        for model in (
            ChatSession,
            ChatMessage,
            EmotionAnalysis,
            ResponseEvaluation,
            ConversationSummary,
            ProactiveCareTask,
            UploadedAttachment,
        ):
            assert (
                db.db.query(model)
                .filter(model.session_id == session_id)
                .count()
                == 0
            )


def test_save_message_rejects_cross_user_session_write():
    create_tables()
    owner_id = f"owner-{uuid4().hex}"
    other_id = f"other-{uuid4().hex}"
    session_id = f"session-{uuid4().hex}"
    with DatabaseManager() as db:
        db.db.add(ChatSession(session_id=session_id, user_id=owner_id))
        db.db.commit()

        try:
            db.save_message(
                session_id=session_id,
                user_id=other_id,
                role="user",
                content="cross-user write",
            )
        except PermissionError:
            pass
        else:
            raise AssertionError("cross-user write should be rejected")
