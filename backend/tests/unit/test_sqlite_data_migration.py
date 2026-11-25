"""Regression tests for the full SQLite-to-MySQL data merge."""

from datetime import datetime

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from backend.database import (
    Base,
    ChatMessage,
    ChatSession,
    EmotionAnalysis,
    UserConsent,
)
from scripts.migrate_sqlite_data_to_mysql import migrate_engines


def _session_factory(path):
    engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    return engine, sessionmaker(autocommit=False, autoflush=False, bind=engine)


def test_full_migration_remaps_message_ids_and_is_idempotent(tmp_path):
    source_engine, SourceSession = _session_factory(tmp_path / "source.db")
    target_engine, TargetSession = _session_factory(tmp_path / "target.db")
    now = datetime.utcnow()

    with SourceSession() as db:
        db.add(
            ChatSession(
                session_id="legacy-session",
                user_id="admin",
                title="旧会话",
                created_at=now,
                updated_at=now,
            )
        )
        db.flush()
        source_message = ChatMessage(
            session_id="legacy-session",
            user_id="admin",
            role="user",
            content="旧消息",
            emotion="neutral",
            created_at=now,
        )
        db.add(source_message)
        db.flush()
        db.add(
            EmotionAnalysis(
                session_id="legacy-session",
                user_id="admin",
                message_id=source_message.id,
                emotion="neutral",
                intensity=5,
                keywords="[]",
                suggestions="[]",
                created_at=now,
            )
        )
        db.add(
            UserConsent(
                user_id="admin",
                consent_type="long_term_memory",
                version="1",
                granted=True,
                created_at=now,
            )
        )
        db.commit()

    with TargetSession() as db:
        db.add(
            ChatSession(
                session_id="new-session",
                user_id="admin",
                title="新会话",
                created_at=now,
                updated_at=now,
            )
        )
        db.flush()
        db.add(
            ChatMessage(
                session_id="new-session",
                user_id="admin",
                role="user",
                content="新消息",
                emotion="neutral",
                created_at=now,
            )
        )
        db.add(
            UserConsent(
                user_id="admin",
                consent_type="long_term_memory",
                version="1",
                granted=False,
                created_at=now,
            )
        )
        db.commit()

    migrate_engines(source_engine, target_engine, apply=True)

    with TargetSession() as db:
        session_ids = {
            row[0]
            for row in db.execute(select(ChatSession.session_id)).all()
        }
        assert session_ids == {"legacy-session", "new-session"}
        legacy_message = (
            db.query(ChatMessage)
            .filter(ChatMessage.content == "旧消息")
            .one()
        )
        analysis = (
            db.query(EmotionAnalysis)
            .filter(EmotionAnalysis.session_id == "legacy-session")
            .one()
        )
        assert analysis.message_id == legacy_message.id
        consent_count = db.scalar(
            select(func.count())
            .select_from(UserConsent)
            .where(
                UserConsent.user_id == "admin",
                UserConsent.consent_type == "long_term_memory",
            )
        )
        assert consent_count == 1
        assert db.query(UserConsent).filter(UserConsent.granted == True).count() == 1

    second_stats = migrate_engines(source_engine, target_engine, apply=True)
    assert not any(
        counts.get("inserted", 0)
        for counts in second_stats.values()
    )
    with TargetSession() as db:
        assert db.query(ChatMessage).filter(ChatMessage.content == "旧消息").count() == 1
        assert db.query(EmotionAnalysis).filter(
            EmotionAnalysis.session_id == "legacy-session"
        ).count() == 1
