"""Make A/B user assignments unique across workers."""

from alembic import op
import sqlalchemy as sa


revision = "023"
down_revision = "022"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "ab_test_group_assignments" not in inspector.get_table_names():
        op.create_table(
            "ab_test_group_assignments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.String(length=100), nullable=True),
            sa.Column("experiment_id", sa.String(length=100), nullable=True),
            sa.Column("group", sa.String(length=50), nullable=True),
            sa.Column("assigned_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index(
            "ix_ab_test_group_assignments_user_id",
            "ab_test_group_assignments",
            ["user_id"],
        )
        op.create_index(
            "ix_ab_test_group_assignments_experiment_id",
            "ab_test_group_assignments",
            ["experiment_id"],
        )
        op.create_index(
            "ix_ab_test_group_assignments_group",
            "ab_test_group_assignments",
            ["group"],
        )
    else:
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


def downgrade():
    op.drop_index(
        "uq_ab_test_group_user_experiment",
        table_name="ab_test_group_assignments",
    )
