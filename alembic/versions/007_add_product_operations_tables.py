"""Add summaries, proactive care, governed skills, auth lifecycle, and usage."""

from alembic import op
import sqlalchemy as sa


revision = "007"
down_revision = "006"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("email", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("phone", sa.String(length=30), nullable=True))
        batch.add_column(sa.Column("email_verified", sa.Boolean(), server_default=sa.false()))
        batch.add_column(sa.Column("phone_verified", sa.Boolean(), server_default=sa.false()))
        batch.add_column(sa.Column("disabled_reason", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("auth_epoch", sa.Integer(), server_default="1", nullable=False))
    op.create_index("ix_users_email", "users", ["email"])
    op.create_index("ix_users_phone", "users", ["phone"])

    op.create_table(
        "conversation_summaries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("session_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("summary", sa.Text()),
        sa.Column("key_facts", sa.Text()),
        sa.Column("emotion_arc", sa.Text()),
        sa.Column("message_count", sa.Integer(), server_default="0"),
        sa.Column("source_hash", sa.String(length=64)),
        sa.Column("created_at", sa.DateTime()),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index(
        "ix_conversation_summaries_session_id",
        "conversation_summaries",
        ["session_id"],
        unique=True,
    )
    op.create_index(
        "ix_conversation_summaries_user_id",
        "conversation_summaries",
        ["user_id"],
    )
    op.create_index(
        "ix_conversation_summaries_source_hash",
        "conversation_summaries",
        ["source_hash"],
    )

    op.create_table(
        "care_preferences",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.false()),
        sa.Column("quiet_start", sa.String(length=5), server_default="22:00"),
        sa.Column("quiet_end", sa.String(length=5), server_default="08:00"),
        sa.Column("daily_limit", sa.Integer(), server_default="2"),
        sa.Column("timezone", sa.String(length=64), server_default="Asia/Shanghai"),
        sa.Column("channel", sa.String(length=30), server_default="in_app"),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index("ix_care_preferences_user_id", "care_preferences", ["user_id"], unique=True)

    op.create_table(
        "proactive_care_tasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("session_id", sa.String(length=100)),
        sa.Column("task_type", sa.String(length=50), server_default="follow_up"),
        sa.Column("message", sa.Text()),
        sa.Column("scheduled_at", sa.DateTime()),
        sa.Column("status", sa.String(length=30), server_default="pending"),
        sa.Column("delivered_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime()),
        sa.Column("updated_at", sa.DateTime()),
    )
    for column in ("task_id", "user_id", "session_id", "scheduled_at", "status"):
        op.create_index(f"ix_proactive_care_tasks_{column}", "proactive_care_tasks", [column], unique=(column == "task_id"))

    op.create_table(
        "skill_definitions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("category", sa.String(length=50)),
        sa.Column("version", sa.String(length=30), server_default="1.0.0"),
        sa.Column("prompt_template", sa.Text()),
        sa.Column("parameters_schema", sa.Text()),
        sa.Column("permissions", sa.Text()),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true()),
        sa.Column("builtin", sa.Boolean(), server_default=sa.false()),
        sa.Column("created_by", sa.String(length=100)),
        sa.Column("created_at", sa.DateTime()),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index("ix_skill_definitions_name", "skill_definitions", ["name"], unique=True)
    op.create_index("ix_skill_definitions_category", "skill_definitions", ["category"])

    op.create_table(
        "user_skill_installations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("skill_name", sa.String(length=100), nullable=False),
        sa.Column("version", sa.String(length=30), server_default="1.0.0"),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true()),
        sa.Column("config", sa.Text()),
        sa.Column("installed_at", sa.DateTime()),
        sa.Column("updated_at", sa.DateTime()),
    )
    op.create_index("ix_user_skill_installations_user_id", "user_skill_installations", ["user_id"])
    op.create_index("ix_user_skill_installations_skill_name", "user_skill_installations", ["skill_name"])
    op.create_index(
        "ux_user_skill_installations_user_skill",
        "user_skill_installations",
        ["user_id", "skill_name"],
        unique=True,
    )

    op.create_table(
        "skill_execution_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("audit_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("skill_name", sa.String(length=100), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("params_redacted", sa.Text()),
        sa.Column("result_summary", sa.Text()),
        sa.Column("latency_ms", sa.Float()),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("audit_id", "user_id", "skill_name", "status"):
        op.create_index(f"ix_skill_execution_audits_{column}", "skill_execution_audits", [column], unique=(column == "audit_id"))

    op.create_table(
        "tool_invocation_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("invocation_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("params_redacted", sa.Text()),
        sa.Column("source_metadata", sa.Text()),
        sa.Column("latency_ms", sa.Float()),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("invocation_id", "user_id", "tool_name", "status"):
        op.create_index(f"ix_tool_invocation_audits_{column}", "tool_invocation_audits", [column], unique=(column == "invocation_id"))

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("jti", sa.String(length=100), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime()),
        sa.Column("replaced_by", sa.String(length=100)),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("jti", "token_hash", "user_id", "expires_at"):
        op.create_index(f"ix_refresh_tokens_{column}", "refresh_tokens", [column], unique=(column in {"jti", "token_hash"}))

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("reset_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("used_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("reset_id", "token_hash", "user_id", "expires_at"):
        op.create_index(f"ix_password_reset_tokens_{column}", "password_reset_tokens", [column], unique=(column in {"reset_id", "token_hash"}))

    op.create_table(
        "user_verification_codes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("channel", sa.String(length=20), nullable=False),
        sa.Column("target", sa.String(length=255), nullable=False),
        sa.Column("code_hash", sa.String(length=128), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("used_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("user_id", "channel", "target", "expires_at"):
        op.create_index(f"ix_user_verification_codes_{column}", "user_verification_codes", [column])

    op.create_table(
        "model_usage_records",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100)),
        sa.Column("session_id", sa.String(length=100)),
        sa.Column("model", sa.String(length=100)),
        sa.Column("input_tokens", sa.Integer(), server_default="0"),
        sa.Column("output_tokens", sa.Integer(), server_default="0"),
        sa.Column("latency_ms", sa.Float(), server_default="0"),
        sa.Column("estimated_cost", sa.Float(), server_default="0"),
        sa.Column("created_at", sa.DateTime()),
    )
    for column in ("user_id", "session_id", "model", "created_at"):
        op.create_index(f"ix_model_usage_records_{column}", "model_usage_records", [column])


def downgrade():
    for table in (
        "model_usage_records",
        "user_verification_codes",
        "password_reset_tokens",
        "refresh_tokens",
        "tool_invocation_audits",
        "skill_execution_audits",
        "user_skill_installations",
        "skill_definitions",
        "proactive_care_tasks",
        "care_preferences",
        "conversation_summaries",
    ):
        op.drop_table(table)
    op.drop_index("ix_users_phone", table_name="users")
    op.drop_index("ix_users_email", table_name="users")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("auth_epoch")
        batch.drop_column("disabled_reason")
        batch.drop_column("phone_verified")
        batch.drop_column("email_verified")
        batch.drop_column("phone")
        batch.drop_column("email")
