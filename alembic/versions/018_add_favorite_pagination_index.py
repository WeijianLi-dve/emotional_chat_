"""Add a composite index for user-scoped favorite cursor pagination."""

from alembic import op


revision = "018"
down_revision = "017"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "ix_user_content_favorites_user_id_id",
        "user_content_favorites",
        ["user_id", "id"],
        unique=False,
    )


def downgrade():
    op.drop_index(
        "ix_user_content_favorites_user_id_id",
        table_name="user_content_favorites",
    )
