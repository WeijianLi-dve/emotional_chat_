"""Add columns that legacy ORM-created databases may be missing."""

from alembic import op
import sqlalchemy as sa


revision = "025"
down_revision = "024"
branch_labels = None
depends_on = None


def _missing_columns(table_name: str) -> set[str]:
    inspector = sa.inspect(op.get_bind())
    return {
        column["name"]
        for column in inspector.get_columns(table_name)
    }


def upgrade():
    columns = _missing_columns("ab_test_experiments")
    with op.batch_alter_table("ab_test_experiments") as batch:
        if "archived_at" not in columns:
            batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        if "archived_by" not in columns:
            batch.add_column(sa.Column("archived_by", sa.String(length=100), nullable=True))

    columns = _missing_columns("care_preferences")
    with op.batch_alter_table("care_preferences") as batch:
        if "growth_reminders_enabled" not in columns:
            batch.add_column(
                sa.Column(
                    "growth_reminders_enabled",
                    sa.Boolean(),
                    server_default=sa.true(),
                    nullable=False,
                )
            )
        if "weekly_review_enabled" not in columns:
            batch.add_column(
                sa.Column(
                    "weekly_review_enabled",
                    sa.Boolean(),
                    server_default=sa.false(),
                    nullable=False,
                )
            )

    columns = _missing_columns("notification_deliveries")
    with op.batch_alter_table("notification_deliveries") as batch:
        if "clicked_at" not in columns:
            batch.add_column(sa.Column("clicked_at", sa.DateTime(), nullable=True))


def downgrade():
    # Compatibility reconciliation only. Dropping these columns could destroy
    # data in a database that acquired them through a normal migration.
    pass
