"""Reconcile legacy MySQL databases created outside Alembic."""

from alembic import op
import sqlalchemy as sa

from backend.database import Base


revision = "026"
down_revision = "025"
branch_labels = None
depends_on = None


NON_NULL_DEFAULTS = {
    ("users", "role"): "user",
    ("users", "auth_epoch"): "1",
    ("users", "mfa_enabled"): "0",
    ("chat_sessions", "pinned"): "0",
    ("chat_sessions", "incognito"): "0",
    ("chat_sessions", "model_strategy"): "balanced",
    ("memory_items", "user_confirmed"): "0",
    ("memory_items", "sensitivity"): "normal",
    # Migration 027 owns these retry fields. Databases reconciled after the ORM
    # models changed need safe values before 027 can introspect them.
    ("background_tasks", "attempts"): "0",
    ("background_tasks", "max_attempts"): "3",
}


def upgrade():
    bind = op.get_bind()
    # Check-first creation is safe for databases that already contain the
    # original tables. Existing rows are never dropped or rewritten.
    Base.metadata.create_all(bind=bind)

    inspector = sa.inspect(bind)
    for table in Base.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            continue
        existing_columns = {
            column["name"]
            for column in inspector.get_columns(table.name)
        }
        for column in table.columns:
            if column.name in existing_columns:
                continue
            new_column = column.copy()
            if not new_column.nullable and new_column.server_default is None:
                default = NON_NULL_DEFAULTS.get((table.name, column.name))
                if default is None:
                    raise RuntimeError(
                        f"缺少安全默认值: {table.name}.{column.name}"
                    )
                new_column.server_default = sa.text(f"'{default}'")
            op.add_column(table.name, new_column)

    # No-op when the historical chain already created the unique index.
    assignment_indexes = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("ab_test_group_assignments")
    }
    if "uq_ab_test_group_user_experiment" not in assignment_indexes:
        op.execute(
            sa.text(
                """
                DELETE FROM ab_test_group_assignments
                WHERE id NOT IN (
                    SELECT keep_id FROM (
                        SELECT MIN(id) AS keep_id
                        FROM ab_test_group_assignments
                        GROUP BY user_id, experiment_id
                    ) AS keep_rows
                )
                """
            )
        )
        op.create_index(
            "uq_ab_test_group_user_experiment",
            "ab_test_group_assignments",
            ["user_id", "experiment_id"],
            unique=True,
        )

    for table in Base.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            continue
        for index in table.indexes:
            index.create(bind=bind, checkfirst=True)


def downgrade():
    # Compatibility reconciliation only. Dropping inferred columns or tables
    # could destroy data that predated Alembic.
    pass
