"""Add MFA/SSO, governance, notifications, benchmarks, and growth plans."""

from alembic import op
import sqlalchemy as sa


revision = "008"
down_revision = "007"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("mfa_enabled", sa.Boolean(), server_default=sa.false(), nullable=False)
        )
        batch.add_column(sa.Column("mfa_secret", sa.Text(), nullable=True))
        batch.add_column(sa.Column("mfa_recovery_codes", sa.Text(), nullable=True))
        batch.add_column(sa.Column("sso_provider", sa.String(length=50), nullable=True))
        batch.add_column(sa.Column("sso_subject", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("sso_email", sa.String(length=255), nullable=True))
    op.create_index("ix_users_sso_provider", "users", ["sso_provider"])
    op.create_index("ix_users_sso_subject", "users", ["sso_subject"])

    op.create_table(
        "sso_login_codes",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("code_hash", sa.String(length=128), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_sso_login_codes_code_hash",
        "sso_login_codes",
        ["code_hash"],
        unique=True,
    )
    op.create_index("ix_sso_login_codes_user_id", "sso_login_codes", ["user_id"])
    op.create_index("ix_sso_login_codes_provider", "sso_login_codes", ["provider"])
    op.create_index("ix_sso_login_codes_expires_at", "sso_login_codes", ["expires_at"])

    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("notification_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=True),
        sa.Column("channel", sa.String(length=30), nullable=False),
        sa.Column("template_key", sa.String(length=100), nullable=False),
        sa.Column("target_masked", sa.String(length=255), nullable=True),
        sa.Column("related_type", sa.String(length=50), nullable=True),
        sa.Column("related_id", sa.String(length=100), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="pending"),
        sa.Column("provider_response", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(), nullable=True),
    )
    for column in ("notification_id", "user_id", "channel", "template_key"):
        op.create_index(
            f"ix_notification_deliveries_{column}",
            "notification_deliveries",
            [column],
            unique=(column == "notification_id"),
        )
    for column in ("related_type", "related_id", "status", "created_at"):
        op.create_index(
            f"ix_notification_deliveries_{column}",
            "notification_deliveries",
            [column],
        )

    op.create_table(
        "quality_benchmark_cases",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("case_id", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("category", sa.String(length=80), server_default="general"),
        sa.Column("user_message", sa.Text(), nullable=False),
        sa.Column("reference_answer", sa.Text(), nullable=True),
        sa.Column("must_include", sa.Text(), server_default="[]"),
        sa.Column("must_not_include", sa.Text(), server_default="[]"),
        sa.Column("min_length", sa.Integer(), server_default="20"),
        sa.Column("max_length", sa.Integer(), server_default="4000"),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_by", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_quality_benchmark_cases_case_id",
        "quality_benchmark_cases",
        ["case_id"],
        unique=True,
    )
    op.create_index(
        "ix_quality_benchmark_cases_category",
        "quality_benchmark_cases",
        ["category"],
    )
    op.create_index(
        "ix_quality_benchmark_cases_created_by",
        "quality_benchmark_cases",
        ["created_by"],
    )

    op.create_table(
        "quality_benchmark_runs",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("run_id", sa.String(length=100), nullable=False),
        sa.Column("case_id", sa.String(length=100), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("generated_response", sa.Text(), nullable=True),
        sa.Column("checks", sa.Text(), nullable=True),
        sa.Column("score", sa.Float(), server_default="0"),
        sa.Column("passed", sa.Boolean(), server_default=sa.false()),
        sa.Column("latency_ms", sa.Float(), server_default="0"),
        sa.Column("model", sa.String(length=100), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_by", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    for column in ("run_id", "case_id", "status"):
        op.create_index(
            f"ix_quality_benchmark_runs_{column}",
            "quality_benchmark_runs",
            [column],
            unique=(column == "run_id"),
        )
    for column in ("created_by", "created_at"):
        op.create_index(
            f"ix_quality_benchmark_runs_{column}",
            "quality_benchmark_runs",
            [column],
        )

    op.create_table(
        "content_sources",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("source_id", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("source_type", sa.String(length=50), server_default="manual"),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("author", sa.String(length=200), nullable=True),
        sa.Column("publisher", sa.String(length=200), nullable=True),
        sa.Column("license_name", sa.String(length=120), nullable=True),
        sa.Column("version", sa.String(length=50), nullable=True),
        sa.Column("checksum", sa.String(length=128), nullable=True),
        sa.Column("review_status", sa.String(length=30), server_default="pending_review"),
        sa.Column("reviewer_id", sa.String(length=100), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_by", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    for column in ("source_id", "source_type", "review_status", "expires_at", "created_by"):
        op.create_index(
            f"ix_content_sources_{column}",
            "content_sources",
            [column],
            unique=(column == "source_id"),
        )

    op.create_table(
        "growth_plans",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("plan_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("goal", sa.Text(), nullable=True),
        sa.Column("motivation", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="active"),
        sa.Column("start_date", sa.DateTime(), nullable=True),
        sa.Column("target_date", sa.DateTime(), nullable=True),
        sa.Column("weekly_target", sa.Integer(), server_default="3"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
    )
    for column in ("plan_id", "user_id", "status", "target_date"):
        op.create_index(
            f"ix_growth_plans_{column}",
            "growth_plans",
            [column],
            unique=(column == "plan_id"),
        )

    op.create_table(
        "growth_plan_checkins",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("checkin_id", sa.String(length=100), nullable=False),
        sa.Column("plan_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("progress", sa.Integer(), server_default="0"),
        sa.Column("mood", sa.String(length=50), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("checkin_date", sa.DateTime(), nullable=True),
    )
    for column in ("checkin_id", "plan_id", "user_id", "created_at", "checkin_date"):
        op.create_index(
            f"ix_growth_plan_checkins_{column}",
            "growth_plan_checkins",
            [column],
            unique=(column == "checkin_id"),
        )


def downgrade():
    for table in (
        "growth_plan_checkins",
        "growth_plans",
        "content_sources",
        "quality_benchmark_runs",
        "quality_benchmark_cases",
        "notification_deliveries",
        "sso_login_codes",
    ):
        op.drop_table(table)
    op.drop_index("ix_users_sso_subject", table_name="users")
    op.drop_index("ix_users_sso_provider", table_name="users")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("sso_email")
        batch.drop_column("sso_subject")
        batch.drop_column("sso_provider")
        batch.drop_column("mfa_recovery_codes")
        batch.drop_column("mfa_secret")
        batch.drop_column("mfa_enabled")
