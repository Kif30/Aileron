"""Additive migration: email/password authentication columns on users table."""

from alembic import op
import sqlalchemy as sa

revision = "0013_email_password_auth"
down_revision = "0012_applied_blr_engine"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("password_hash", sa.String(255), nullable=False, server_default=""))
        batch.add_column(sa.Column("auth_provider", sa.String(32), nullable=False, server_default="google"))
        batch.add_column(sa.Column("email_verified", sa.Boolean(), nullable=False, server_default="0"))


def downgrade():
    with op.batch_alter_table("users") as batch:
        batch.drop_column("email_verified")
        batch.drop_column("auth_provider")
        batch.drop_column("password_hash")
