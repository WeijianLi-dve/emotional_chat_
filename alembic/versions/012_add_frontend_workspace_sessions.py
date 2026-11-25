"""Add session organization, branching, and incognito metadata."""

from alembic import op
import sqlalchemy as sa


revision = "012"
down_revision = "011"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("chat_sessions") as batch:
        batch.add_column(sa.Column("folder", sa.String(length=100), nullable=True))
        batch.add_column(
            sa.Column("tags", sa.Text(), server_default="[]", nullable=True)
        )
        batch.add_column(
            sa.Column(
                "pinned",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            )
        )
        batch.add_column(
            sa.Column("parent_session_id", sa.String(length=100), nullable=True)
        )
        batch.add_column(sa.Column("branched_from_message_id", sa.BigInteger(), nullable=True))
        batch.add_column(
            sa.Column(
                "incognito",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            )
        )
        batch.add_column(
            sa.Column(
                "model_strategy",
                sa.String(length=30),
                server_default="balanced",
                nullable=False,
            )
        )
    op.create_index("ix_chat_sessions_folder", "chat_sessions", ["folder"])
    op.create_index("ix_chat_sessions_pinned", "chat_sessions", ["pinned"])
    op.create_index(
        "ix_chat_sessions_parent_session_id",
        "chat_sessions",
        ["parent_session_id"],
    )


def downgrade():
    op.drop_index("ix_chat_sessions_parent_session_id", table_name="chat_sessions")
    op.drop_index("ix_chat_sessions_pinned", table_name="chat_sessions")
    op.drop_index("ix_chat_sessions_folder", table_name="chat_sessions")
    with op.batch_alter_table("chat_sessions") as batch:
        batch.drop_column("model_strategy")
        batch.drop_column("incognito")
        batch.drop_column("branched_from_message_id")
        batch.drop_column("parent_session_id")
        batch.drop_column("pinned")
        batch.drop_column("tags")
        batch.drop_column("folder")
