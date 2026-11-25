"""add user authentication fields

Revision ID: 005
Revises: 004
Create Date: 2026-11-20 09:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "005"
down_revision = "004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    columns = {column["name"] for column in inspector.get_columns("users")}
    with op.batch_alter_table("users") as batch_op:
        if "password_hash" not in columns:
            batch_op.add_column(
                sa.Column("password_hash", sa.String(length=255), nullable=True)
            )
        if "role" not in columns:
            batch_op.add_column(
                sa.Column(
                    "role",
                    sa.String(length=30),
                    nullable=False,
                    server_default="user",
                )
            )

    indexes = {index["name"] for index in inspector.get_indexes("users")}
    if "ux_users_username" not in indexes:
        op.create_index("ux_users_username", "users", ["username"], unique=True)


def downgrade() -> None:
    op.drop_index("ux_users_username", table_name="users")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("role")
        batch_op.drop_column("password_hash")
