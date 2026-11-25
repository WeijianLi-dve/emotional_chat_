"""Add notification click tracking for operations conversion metrics."""

from alembic import op
import sqlalchemy as sa


revision = "020"
down_revision = "019"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "notification_deliveries",
        sa.Column("clicked_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_notification_deliveries_clicked_at",
        "notification_deliveries",
        ["clicked_at"],
    )


def downgrade():
    op.drop_index(
        "ix_notification_deliveries_clicked_at",
        table_name="notification_deliveries",
    )
    op.drop_column("notification_deliveries", "clicked_at")
