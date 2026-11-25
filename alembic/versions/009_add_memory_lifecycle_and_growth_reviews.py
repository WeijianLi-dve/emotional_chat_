"""Add memory lifecycle, benchmark suites, mood journal, and reviews."""

from alembic import op
import sqlalchemy as sa


revision = "009"
down_revision = "008"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "memory_items" not in inspector.get_table_names():
        # Older local databases had this table from ORM bootstrap, while the
        # historical Alembic chain never created it. Keep clean installs
        # runnable without rewriting the published initial migration.
        op.create_table(
            "memory_items",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("memory_id", sa.String(length=100), nullable=True),
            sa.Column("user_id", sa.String(length=100), nullable=True),
            sa.Column("session_id", sa.String(length=100), nullable=True),
            sa.Column("content", sa.Text(), nullable=True),
            sa.Column("summary", sa.Text(), nullable=True),
            sa.Column("memory_type", sa.String(length=50), nullable=True),
            sa.Column("emotion", sa.String(length=50), nullable=True),
            sa.Column("emotion_intensity", sa.Float(), nullable=True),
            sa.Column("importance", sa.Float(), nullable=True),
            sa.Column("extraction_method", sa.String(length=50), nullable=True),
            sa.Column("keywords", sa.Text(), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true()),
            sa.Column("access_count", sa.Integer(), server_default="0"),
            sa.Column("last_accessed", sa.DateTime(), nullable=True),
            sa.Column("source_message_id", sa.BigInteger(), nullable=True),
            sa.Column(
                "user_confirmed",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            ),
            sa.Column(
                "sensitivity",
                sa.String(length=20),
                server_default="normal",
                nullable=False,
            ),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index(
            "ix_memory_items_memory_id",
            "memory_items",
            ["memory_id"],
            unique=True,
        )
        op.create_index("ix_memory_items_user_id", "memory_items", ["user_id"])
        op.create_index("ix_memory_items_session_id", "memory_items", ["session_id"])
    else:
        with op.batch_alter_table("memory_items") as batch:
            batch.add_column(sa.Column("source_message_id", sa.BigInteger(), nullable=True))
            batch.add_column(
                sa.Column("user_confirmed", sa.Boolean(), server_default=sa.false(), nullable=False)
            )
            batch.add_column(
                sa.Column("sensitivity", sa.String(length=20), server_default="normal", nullable=False)
            )
            batch.add_column(sa.Column("expires_at", sa.DateTime(), nullable=True))
    op.create_index("ix_memory_items_expires_at", "memory_items", ["expires_at"])

    with op.batch_alter_table("quality_benchmark_cases") as batch:
        batch.add_column(
            sa.Column("test_type", sa.String(length=40), server_default="quality", nullable=True)
        )
        batch.add_column(
            sa.Column("severity", sa.String(length=20), server_default="medium", nullable=True)
        )
    op.create_index(
        "ix_quality_benchmark_cases_test_type",
        "quality_benchmark_cases",
        ["test_type"],
    )

    op.create_table(
        "mood_journal_entries",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("entry_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("mood", sa.String(length=50), nullable=True),
        sa.Column("intensity", sa.Integer(), server_default="5"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("tags", sa.Text(), server_default="[]"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_mood_journal_entries_entry_id",
        "mood_journal_entries",
        ["entry_id"],
        unique=True,
    )
    op.create_index("ix_mood_journal_entries_user_id", "mood_journal_entries", ["user_id"])
    op.create_index("ix_mood_journal_entries_mood", "mood_journal_entries", ["mood"])
    op.create_index(
        "ix_mood_journal_entries_created_at",
        "mood_journal_entries",
        ["created_at"],
    )

    op.create_table(
        "growth_reviews",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("review_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("period_start", sa.DateTime(), nullable=True),
        sa.Column("period_end", sa.DateTime(), nullable=True),
        sa.Column("review_type", sa.String(length=30), server_default="stage"),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("highlights", sa.Text(), nullable=True),
        sa.Column("next_focus", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_growth_reviews_review_id", "growth_reviews", ["review_id"], unique=True)
    op.create_index("ix_growth_reviews_user_id", "growth_reviews", ["user_id"])
    op.create_index("ix_growth_reviews_period_start", "growth_reviews", ["period_start"])
    op.create_index("ix_growth_reviews_period_end", "growth_reviews", ["period_end"])
    op.create_index("ix_growth_reviews_review_type", "growth_reviews", ["review_type"])


def downgrade():
    op.drop_table("growth_reviews")
    op.drop_table("mood_journal_entries")
    op.drop_index(
        "ix_quality_benchmark_cases_test_type",
        table_name="quality_benchmark_cases",
    )
    with op.batch_alter_table("quality_benchmark_cases") as batch:
        batch.drop_column("severity")
        batch.drop_column("test_type")
    op.drop_index("ix_memory_items_expires_at", table_name="memory_items")
    with op.batch_alter_table("memory_items") as batch:
        batch.drop_column("expires_at")
        batch.drop_column("sensitivity")
        batch.drop_column("user_confirmed")
        batch.drop_column("source_message_id")
