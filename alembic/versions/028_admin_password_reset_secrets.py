"""Add encrypted administrator-reset password storage."""

from alembic import op
import sqlalchemy as sa


revision = "028"
down_revision = "027"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("admin_password_reset_secrets"):
        return
    op.create_table(
        "admin_password_reset_secrets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(length=100), nullable=False),
        sa.Column("password_encrypted", sa.Text(), nullable=False),
        sa.Column("created_by", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_admin_password_reset_secrets_user_id",
        "admin_password_reset_secrets",
        ["user_id"],
        unique=True,
    )
    op.create_index(
        "ix_admin_password_reset_secrets_created_by",
        "admin_password_reset_secrets",
        ["created_by"],
        unique=False,
    )


def downgrade():
    op.drop_index(
        "ix_admin_password_reset_secrets_created_by",
        table_name="admin_password_reset_secrets",
    )
    op.drop_index(
        "ix_admin_password_reset_secrets_user_id",
        table_name="admin_password_reset_secrets",
    )
    op.drop_table("admin_password_reset_secrets")
