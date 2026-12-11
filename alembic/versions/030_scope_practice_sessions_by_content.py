"""Scope practice timer state by practice content."""

from alembic import op
import sqlalchemy as sa


revision = "030"
down_revision = "029"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    indexes = {
        item["name"] for item in inspector.get_indexes("self_help_practice_sessions")
    }
    if "ix_self_help_practice_sessions_user_id" in indexes:
        op.drop_index(
            "ix_self_help_practice_sessions_user_id",
            table_name="self_help_practice_sessions",
        )
    op.create_index(
        "ix_self_help_practice_sessions_user_id",
        "self_help_practice_sessions",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "uq_self_help_practice_sessions_user_content",
        "self_help_practice_sessions",
        ["user_id", "content_id"],
        unique=True,
    )


def downgrade():
    op.drop_index(
        "uq_self_help_practice_sessions_user_content",
        table_name="self_help_practice_sessions",
    )
    op.drop_index(
        "ix_self_help_practice_sessions_user_id",
        table_name="self_help_practice_sessions",
    )
    op.create_index(
        "ix_self_help_practice_sessions_user_id",
        "self_help_practice_sessions",
        ["user_id"],
        unique=True,
    )
