"""Additive migration: GitHub/Microsoft OAuth identities, linked providers, onboarding flag, and password reset tokens."""

from alembic import op
import sqlalchemy as sa

revision = "0014_multi_oauth_and_resets"
down_revision = "0013_email_password_auth"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("github_sub", sa.String(128), nullable=True))
        batch.add_column(sa.Column("microsoft_sub", sa.String(128), nullable=True))
        batch.add_column(sa.Column("linked_providers", sa.JSON(), nullable=False, server_default="[]"))
        batch.add_column(sa.Column("terms_accepted_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("onboarding_completed", sa.Boolean(), nullable=False, server_default="0"))
        batch.create_index("ix_users_github_sub", ["github_sub"], unique=True)
        batch.create_index("ix_users_microsoft_sub", ["microsoft_sub"], unique=True)

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])


def downgrade():
    op.drop_index("ix_password_reset_tokens_user_id", table_name="password_reset_tokens")
    op.drop_index("ix_password_reset_tokens_token_hash", table_name="password_reset_tokens")
    op.drop_table("password_reset_tokens")

    with op.batch_alter_table("users") as batch:
        batch.drop_index("ix_users_microsoft_sub")
        batch.drop_index("ix_users_github_sub")
        batch.drop_column("onboarding_completed")
        batch.drop_column("terms_accepted_at")
        batch.drop_column("linked_providers")
        batch.drop_column("microsoft_sub")
        batch.drop_column("github_sub")
