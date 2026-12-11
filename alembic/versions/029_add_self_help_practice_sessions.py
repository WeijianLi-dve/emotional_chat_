"""Add resumable self-help practice timer state."""

from alembic import op
import sqlalchemy as sa


revision = "029"
down_revision = "028"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("self_help_practice_sessions"):
        return
    op.create_table(
        "self_help_practice_sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("content_id", sa.String(length=100), nullable=False),
        sa.Column("total_seconds", sa.Integer(), nullable=False),
        sa.Column("remaining_seconds", sa.Integer(), nullable=False),
        sa.Column("elapsed_seconds", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("deadline_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index(
        "ix_self_help_practice_sessions_user_id",
        "self_help_practice_sessions",
        ["user_id"],
        unique=True,
    )
    op.create_index(
        "ix_self_help_practice_sessions_content_id",
        "self_help_practice_sessions",
        ["content_id"],
        unique=False,
    )


def downgrade():
    op.drop_index(
        "ix_self_help_practice_sessions_content_id",
        table_name="self_help_practice_sessions",
    )
    op.drop_index(
        "ix_self_help_practice_sessions_user_id",
        table_name="self_help_practice_sessions",
    )
    op.drop_table("self_help_practice_sessions")
