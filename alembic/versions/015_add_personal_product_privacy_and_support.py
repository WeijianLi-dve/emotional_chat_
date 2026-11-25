"""Add personal app lock, safety plan, trusted contact, memory summaries, and favorites."""

from alembic import op
import sqlalchemy as sa


revision = "015"
down_revision = "014"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "user_app_lock_settings",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("biometric_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("auto_lock_minutes", sa.Integer(), server_default="5"),
        sa.Column("pin_hash", sa.String(length=255), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_user_app_lock_settings_user_id",
        "user_app_lock_settings",
        ["user_id"],
        unique=True,
    )

    op.create_table(
        "personal_safety_plans",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("warning_signs", sa.Text(), server_default="[]"),
        sa.Column("coping_steps", sa.Text(), server_default="[]"),
        sa.Column("safe_environment", sa.Text(), nullable=True),
        sa.Column("professional_contacts", sa.Text(), server_default="[]"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_personal_safety_plans_user_id",
        "personal_safety_plans",
        ["user_id"],
        unique=True,
    )

    op.create_table(
        "trusted_contacts",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("contact_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("relationship", sa.String(length=100), nullable=True),
        sa.Column("email", sa.Text(), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("consent_confirmed", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_trusted_contacts_contact_id", "trusted_contacts", ["contact_id"], unique=True)
    op.create_index("ix_trusted_contacts_user_id", "trusted_contacts", ["user_id"])

    op.create_table(
        "user_memory_summaries",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("summary_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("tags", sa.Text(), server_default="[]"),
        sa.Column("source_memory_ids", sa.Text(), server_default="[]"),
        sa.Column("user_confirmed", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_user_memory_summaries_summary_id", "user_memory_summaries", ["summary_id"], unique=True)
    op.create_index("ix_user_memory_summaries_user_id", "user_memory_summaries", ["user_id"])

    op.create_table(
        "continuity_prompt_dismissals",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("source_memory_id", sa.String(length=100), nullable=False),
        sa.Column("dismissed_until", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_continuity_prompt_dismissals_user_id", "continuity_prompt_dismissals", ["user_id"])
    op.create_index("ix_continuity_prompt_dismissals_source_memory_id", "continuity_prompt_dismissals", ["source_memory_id"])

    op.create_table(
        "user_content_favorites",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("favorite_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("resource_type", sa.String(length=40), nullable=False),
        sa.Column("resource_id", sa.String(length=100), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_user_content_favorites_favorite_id", "user_content_favorites", ["favorite_id"], unique=True)
    for column in ("user_id", "resource_type", "resource_id"):
        op.create_index(
            f"ix_user_content_favorites_{column}",
            "user_content_favorites",
            [column],
        )


def downgrade():
    op.drop_table("user_content_favorites")
    op.drop_table("continuity_prompt_dismissals")
    op.drop_table("user_memory_summaries")
    op.drop_table("trusted_contacts")
    op.drop_table("personal_safety_plans")
    op.drop_table("user_app_lock_settings")
