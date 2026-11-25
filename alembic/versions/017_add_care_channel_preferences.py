"""Add category controls for proactive care notifications."""

from alembic import op
import sqlalchemy as sa


revision = "017"
down_revision = "016"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "care_preferences",
        sa.Column(
            "growth_reminders_enabled",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )
    op.add_column(
        "care_preferences",
        sa.Column(
            "weekly_review_enabled",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )


def downgrade():
    op.drop_column("care_preferences", "weekly_review_enabled")
    op.drop_column("care_preferences", "growth_reminders_enabled")
