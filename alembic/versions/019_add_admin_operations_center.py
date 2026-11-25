"""Add runtime configuration, audit, announcements, and experiment archive."""

from alembic import op
import sqlalchemy as sa


revision = "019"
down_revision = "018"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "ab_test_experiments",
        sa.Column("archived_at", sa.DateTime(), nullable=True),
    )
    op.add_column(
        "ab_test_experiments",
        sa.Column("archived_by", sa.String(length=100), nullable=True),
    )
    op.create_index(
        "ix_ab_test_experiments_archived_at",
        "ab_test_experiments",
        ["archived_at"],
    )
    op.create_table(
        "runtime_feature_flags",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(length=100), nullable=False),
        sa.Column("value", sa.Text(), nullable=False, server_default="false"),
        sa.Column(
            "value_type",
            sa.String(length=20),
            nullable=False,
            server_default="boolean",
        ),
        sa.Column("label", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("updated_by", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_runtime_feature_flags_key",
        "runtime_feature_flags",
        ["key"],
        unique=True,
    )
    op.create_table(
        "runtime_config_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("config_key", sa.String(length=100), nullable=False),
        sa.Column("before_value", sa.Text(), nullable=True),
        sa.Column("after_value", sa.Text(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("changed_by", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_runtime_config_audits_config_key",
        "runtime_config_audits",
        ["config_key"],
    )
    op.create_index(
        "ix_runtime_config_audits_changed_by",
        "runtime_config_audits",
        ["changed_by"],
    )
    op.create_index(
        "ix_runtime_config_audits_created_at",
        "runtime_config_audits",
        ["created_at"],
    )
    op.create_table(
        "system_announcements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "announcement_id",
            sa.String(length=100),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "severity",
            sa.String(length=20),
            nullable=True,
            server_default="info",
        ),
        sa.Column(
            "audience",
            sa.String(length=30),
            nullable=True,
            server_default="all",
        ),
        sa.Column(
            "enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("starts_at", sa.DateTime(), nullable=True),
        sa.Column("ends_at", sa.DateTime(), nullable=True),
        sa.Column("created_by", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_system_announcements_announcement_id",
        "system_announcements",
        ["announcement_id"],
        unique=True,
    )
    op.create_index(
        "ix_system_announcements_severity",
        "system_announcements",
        ["severity"],
    )
    op.create_index(
        "ix_system_announcements_audience",
        "system_announcements",
        ["audience"],
    )
    op.create_index(
        "ix_system_announcements_starts_at",
        "system_announcements",
        ["starts_at"],
    )
    op.create_index(
        "ix_system_announcements_ends_at",
        "system_announcements",
        ["ends_at"],
    )


def downgrade():
    op.drop_table("system_announcements")
    op.drop_table("runtime_config_audits")
    op.drop_table("runtime_feature_flags")
    op.drop_index(
        "ix_ab_test_experiments_archived_at",
        table_name="ab_test_experiments",
    )
    op.drop_column("ab_test_experiments", "archived_by")
    op.drop_column("ab_test_experiments", "archived_at")
