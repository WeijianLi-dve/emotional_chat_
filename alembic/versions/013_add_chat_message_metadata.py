"""Add persisted answer metadata to chat messages."""

from alembic import op
import sqlalchemy as sa


revision = "013"
down_revision = "012"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("chat_messages") as batch:
        batch.add_column(sa.Column("metadata_json", sa.Text(), nullable=True))


def downgrade():
    with op.batch_alter_table("chat_messages") as batch:
        batch.drop_column("metadata_json")
