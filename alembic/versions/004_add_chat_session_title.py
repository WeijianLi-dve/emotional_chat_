"""add chat session title

Revision ID: 004
Revises: 003
Create Date: 2026-11-19 17:50:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "004"
down_revision = "003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    columns = {
        column["name"]
        for column in sa.inspect(connection).get_columns("chat_sessions")
    }
    if "title" not in columns:
        with op.batch_alter_table("chat_sessions") as batch_op:
            batch_op.add_column(sa.Column("title", sa.String(length=200), nullable=True))


def downgrade() -> None:
    connection = op.get_bind()
    columns = {
        column["name"]
        for column in sa.inspect(connection).get_columns("chat_sessions")
    }
    if "title" in columns:
        with op.batch_alter_table("chat_sessions") as batch_op:
            batch_op.drop_column("title")
