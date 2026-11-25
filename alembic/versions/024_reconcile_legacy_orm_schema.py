"""Create legacy ORM tables omitted from the historical migration chain."""

from alembic import op

from backend.database import Base


revision = "024"
down_revision = "023"
branch_labels = None
depends_on = None


def upgrade():
    # Some early tables were historically created by ``Base.metadata``
    # instead of Alembic. ``create_all`` is check-first and therefore safely
    # reconciles clean installs and long-lived local databases without
    # dropping or rewriting existing data.
    Base.metadata.create_all(bind=op.get_bind())


def downgrade():
    # This is a compatibility reconciliation, not a reversible business
    # migration. Older databases may legitimately contain these tables.
    pass
