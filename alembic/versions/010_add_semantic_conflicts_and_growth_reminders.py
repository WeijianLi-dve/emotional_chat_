"""Add semantic memory conflicts, adaptive difficulty, and reminders."""

from alembic import op
import sqlalchemy as sa


revision = "010"
down_revision = "009"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("growth_plans") as batch:
        batch.add_column(
            sa.Column("difficulty_level", sa.String(length=30), server_default="standard")
        )
        batch.add_column(
            sa.Column(
                "adaptive_difficulty",
                sa.Boolean(),
                server_default=sa.true(),
                nullable=False,
            )
        )
    with op.batch_alter_table("growth_plan_checkins") as batch:
        batch.add_column(sa.Column("incomplete_reason", sa.Text(), nullable=True))

    op.create_table(
        "growth_reminders",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("reminder_id", sa.String(length=100), nullable=False),
        sa.Column("plan_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("schedule_time", sa.String(length=5), server_default="20:00"),
        sa.Column("frequency", sa.String(length=20), server_default="daily"),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("next_remind_at", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="pending"),
        sa.Column("last_sent_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    for column in (
        "reminder_id",
        "plan_id",
        "user_id",
        "next_remind_at",
        "status",
    ):
        op.create_index(
            f"ix_growth_reminders_{column}",
            "growth_reminders",
            [column],
            unique=(column == "reminder_id"),
        )

    op.create_table(
        "memory_conflicts",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("conflict_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("left_memory_id", sa.String(length=100), nullable=False),
        sa.Column("right_memory_id", sa.String(length=100), nullable=False),
        sa.Column("relation", sa.String(length=30), server_default="contradiction"),
        sa.Column("confidence", sa.Float(), server_default="0"),
        sa.Column("rationale", sa.Text(), nullable=True),
        sa.Column("detected_by", sa.String(length=50), server_default="lexical_fallback"),
        sa.Column("status", sa.String(length=30), server_default="open"),
        sa.Column("resolution", sa.String(length=50), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
    )
    for column in (
        "conflict_id",
        "user_id",
        "left_memory_id",
        "right_memory_id",
        "status",
        "created_at",
    ):
        op.create_index(
            f"ix_memory_conflicts_{column}",
            "memory_conflicts",
            [column],
            unique=(column == "conflict_id"),
        )


def downgrade():
    op.drop_table("memory_conflicts")
    op.drop_table("growth_reminders")
    with op.batch_alter_table("growth_plan_checkins") as batch:
        batch.drop_column("incomplete_reason")
    with op.batch_alter_table("growth_plans") as batch:
        batch.drop_column("adaptive_difficulty")
        batch.drop_column("difficulty_level")
