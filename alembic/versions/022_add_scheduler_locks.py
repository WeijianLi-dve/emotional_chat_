"""Add cross-worker scheduler leases."""

from alembic import op
import sqlalchemy as sa


revision = "022"
down_revision = "021"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "scheduler_locks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lock_name", sa.String(length=100), nullable=False),
        sa.Column("owner_id", sa.String(length=150), nullable=False),
        sa.Column("locked_until", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_scheduler_locks_lock_name",
        "scheduler_locks",
        ["lock_name"],
        unique=True,
    )
    op.create_index(
        "ix_scheduler_locks_locked_until",
        "scheduler_locks",
        ["locked_until"],
    )


def downgrade():
    op.drop_table("scheduler_locks")
