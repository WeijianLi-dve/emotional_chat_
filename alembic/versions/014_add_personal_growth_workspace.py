"""Add long-term growth archive, coach state, and self-help records."""

from alembic import op
import sqlalchemy as sa


revision = "014"
down_revision = "013"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "growth_timeline_events",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("event_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("event_type", sa.String(length=40), server_default="event"),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("tags", sa.Text(), server_default="[]"),
        sa.Column("event_date", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_growth_timeline_events_event_id",
        "growth_timeline_events",
        ["event_id"],
        unique=True,
    )
    for column in ("user_id", "event_type", "event_date"):
        op.create_index(
            f"ix_growth_timeline_events_{column}",
            "growth_timeline_events",
            [column],
        )

    op.create_table(
        "user_growth_coach_states",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("mode", sa.String(length=30), server_default="normal"),
        sa.Column("difficulty_factor", sa.Float(), server_default="1.0"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("resume_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_user_growth_coach_states_user_id",
        "user_growth_coach_states",
        ["user_id"],
        unique=True,
    )

    op.create_table(
        "self_help_favorites",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("favorite_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("content_id", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_self_help_favorites_favorite_id",
        "self_help_favorites",
        ["favorite_id"],
        unique=True,
    )
    op.create_index(
        "ix_self_help_favorites_user_id",
        "self_help_favorites",
        ["user_id"],
    )
    op.create_index(
        "ix_self_help_favorites_content_id",
        "self_help_favorites",
        ["content_id"],
    )

    op.create_table(
        "self_help_practice_records",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("record_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("content_id", sa.String(length=100), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), server_default="0"),
        sa.Column("completed", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=True),
        sa.Column("helpful", sa.Boolean(), nullable=True),
        sa.Column("feedback", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_self_help_practice_records_record_id",
        "self_help_practice_records",
        ["record_id"],
        unique=True,
    )
    for column in ("user_id", "content_id", "created_at"):
        op.create_index(
            f"ix_self_help_practice_records_{column}",
            "self_help_practice_records",
            [column],
        )


def downgrade():
    op.drop_table("self_help_practice_records")
    op.drop_table("self_help_favorites")
    op.drop_table("user_growth_coach_states")
    op.drop_table("growth_timeline_events")
