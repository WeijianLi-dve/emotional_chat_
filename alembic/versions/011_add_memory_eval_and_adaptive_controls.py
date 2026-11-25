"""Add conflict annotations, memory policies, and adaptive reminders."""

from alembic import op
import sqlalchemy as sa


revision = "011"
down_revision = "010"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("growth_reminders") as batch:
        batch.add_column(sa.Column("quiet_start", sa.String(length=5), server_default="22:00"))
        batch.add_column(sa.Column("quiet_end", sa.String(length=5), server_default="08:00"))
        batch.add_column(
            sa.Column("external_channel", sa.String(length=20), server_default="in_app")
        )
        batch.add_column(sa.Column("snooze_until", sa.DateTime(), nullable=True))

    op.create_table(
        "user_memory_policies",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("decay_speed", sa.String(length=20), server_default="standard"),
        sa.Column("normal_retention_days", sa.Integer(), server_default="365"),
        sa.Column("sensitive_retention_days", sa.Integer(), server_default="30"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_user_memory_policies_user_id",
        "user_memory_policies",
        ["user_id"],
        unique=True,
    )

    op.create_table(
        "memory_conflict_annotations",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("case_id", sa.String(length=100), nullable=False),
        sa.Column("left_text", sa.Text(), nullable=False),
        sa.Column("right_text", sa.Text(), nullable=False),
        sa.Column("expected_relation", sa.String(length=30), server_default="unrelated"),
        sa.Column("predicted_relation", sa.String(length=30), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("source", sa.String(length=50), server_default="seed"),
        sa.Column("reviewer_id", sa.String(length=100), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_memory_conflict_annotations_case_id",
        "memory_conflict_annotations",
        ["case_id"],
        unique=True,
    )

    op.create_table(
        "recommendation_feedback",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("feedback_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("signal", sa.String(length=30), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_recommendation_feedback_feedback_id",
        "recommendation_feedback",
        ["feedback_id"],
        unique=True,
    )
    for column in ("user_id", "category", "signal", "created_at"):
        op.create_index(
            f"ix_recommendation_feedback_{column}",
            "recommendation_feedback",
            [column],
        )


def downgrade():
    op.drop_table("recommendation_feedback")
    op.drop_table("memory_conflict_annotations")
    op.drop_table("user_memory_policies")
    with op.batch_alter_table("growth_reminders") as batch:
        batch.drop_column("snooze_until")
        batch.drop_column("external_channel")
        batch.drop_column("quiet_end")
        batch.drop_column("quiet_start")
