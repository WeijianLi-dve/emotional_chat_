"""Add shared rate-limit buckets and retryable task fields."""

from alembic import op
import sqlalchemy as sa


revision = "027"
down_revision = "026"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("rate_limit_buckets"):
        op.create_table(
            "rate_limit_buckets",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("scope_key", sa.String(length=255), nullable=False),
            sa.Column(
                "failure_count",
                sa.Integer(),
                nullable=False,
                server_default="0",
            ),
            sa.Column("window_started_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
    rate_limit_indexes = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("rate_limit_buckets")
    }
    if "ix_rate_limit_buckets_scope_key" not in rate_limit_indexes:
        op.create_index(
            "ix_rate_limit_buckets_scope_key",
            "rate_limit_buckets",
            ["scope_key"],
            unique=True,
        )

    existing_columns = {
        column["name"]
        for column in sa.inspect(bind).get_columns("background_tasks")
    }
    with op.batch_alter_table("background_tasks") as batch:
        if "attempts" not in existing_columns:
            batch.add_column(
                sa.Column(
                    "attempts",
                    sa.Integer(),
                    nullable=False,
                    server_default="0",
                )
            )
        if "max_attempts" not in existing_columns:
            batch.add_column(
                sa.Column(
                    "max_attempts",
                    sa.Integer(),
                    nullable=False,
                    server_default="3",
                )
            )
        if "next_retry_at" not in existing_columns:
            batch.add_column(
                sa.Column("next_retry_at", sa.DateTime(), nullable=True)
            )
        if "last_error" not in existing_columns:
            batch.add_column(sa.Column("last_error", sa.Text(), nullable=True))
    task_indexes = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("background_tasks")
    }
    if "ix_background_tasks_next_retry_at" not in task_indexes:
        op.create_index(
            "ix_background_tasks_next_retry_at",
            "background_tasks",
            ["next_retry_at"],
        )


def downgrade():
    op.drop_index(
        "ix_background_tasks_next_retry_at",
        table_name="background_tasks",
    )
    with op.batch_alter_table("background_tasks") as batch:
        batch.drop_column("last_error")
        batch.drop_column("next_retry_at")
        batch.drop_column("max_attempts")
        batch.drop_column("attempts")
    op.drop_index(
        "ix_rate_limit_buckets_scope_key",
        table_name="rate_limit_buckets",
    )
    op.drop_table("rate_limit_buckets")
