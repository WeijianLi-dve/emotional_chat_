"""Add crisis safety, consent, and attachment retention tables."""

from alembic import op
import sqlalchemy as sa


revision = "006"
down_revision = "005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "crisis_events",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("event_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("session_id", sa.String(length=100), nullable=False),
        sa.Column("risk_level", sa.String(length=20), nullable=False),
        sa.Column("risk_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("signals", sa.Text(), nullable=False),
        sa.Column(
            "response_mode",
            sa.String(length=50),
            nullable=False,
            server_default="crisis_support",
        ),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="open"),
        sa.Column("handoff_requested_at", sa.DateTime(), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
        sa.Column("assigned_to", sa.String(length=100), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_crisis_events_event_id", "crisis_events", ["event_id"], unique=True)
    op.create_index("ix_crisis_events_user_id", "crisis_events", ["user_id"])
    op.create_index("ix_crisis_events_session_id", "crisis_events", ["session_id"])
    op.create_index("ix_crisis_events_risk_level", "crisis_events", ["risk_level"])
    op.create_index("ix_crisis_events_status", "crisis_events", ["status"])
    op.create_index("ix_crisis_events_assigned_to", "crisis_events", ["assigned_to"])
    op.create_index("ix_crisis_events_created_at", "crisis_events", ["created_at"])

    op.create_table(
        "user_consents",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("consent_type", sa.String(length=80), nullable=False),
        sa.Column("version", sa.String(length=30), nullable=False),
        sa.Column("granted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("consent_metadata", sa.Text(), nullable=True),
        sa.Column("granted_at", sa.DateTime(), nullable=True),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_user_consents_user_id", "user_consents", ["user_id"])
    op.create_index("ix_user_consents_consent_type", "user_consents", ["consent_type"])

    op.create_table(
        "uploaded_attachments",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("file_id", sa.String(length=100), nullable=False),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("session_id", sa.String(length=100), nullable=True),
        sa.Column("original_name", sa.String(length=255), nullable=True),
        sa.Column("stored_path", sa.Text(), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_uploaded_attachments_file_id",
        "uploaded_attachments",
        ["file_id"],
        unique=True,
    )
    op.create_index("ix_uploaded_attachments_user_id", "uploaded_attachments", ["user_id"])
    op.create_index(
        "ix_uploaded_attachments_session_id",
        "uploaded_attachments",
        ["session_id"],
    )
    op.create_index(
        "ix_uploaded_attachments_created_at",
        "uploaded_attachments",
        ["created_at"],
    )
    op.create_index(
        "ix_uploaded_attachments_expires_at",
        "uploaded_attachments",
        ["expires_at"],
    )


def downgrade():
    op.drop_index("ix_uploaded_attachments_expires_at", table_name="uploaded_attachments")
    op.drop_index("ix_uploaded_attachments_created_at", table_name="uploaded_attachments")
    op.drop_index("ix_uploaded_attachments_session_id", table_name="uploaded_attachments")
    op.drop_index("ix_uploaded_attachments_user_id", table_name="uploaded_attachments")
    op.drop_index("ix_uploaded_attachments_file_id", table_name="uploaded_attachments")
    op.drop_table("uploaded_attachments")

    op.drop_index("ix_user_consents_consent_type", table_name="user_consents")
    op.drop_index("ix_user_consents_user_id", table_name="user_consents")
    op.drop_table("user_consents")

    op.drop_index("ix_crisis_events_created_at", table_name="crisis_events")
    op.drop_index("ix_crisis_events_assigned_to", table_name="crisis_events")
    op.drop_index("ix_crisis_events_status", table_name="crisis_events")
    op.drop_index("ix_crisis_events_risk_level", table_name="crisis_events")
    op.drop_index("ix_crisis_events_session_id", table_name="crisis_events")
    op.drop_index("ix_crisis_events_user_id", table_name="crisis_events")
    op.drop_index("ix_crisis_events_event_id", table_name="crisis_events")
    op.drop_table("crisis_events")
