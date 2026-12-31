"""Add hybrid discovery_sources, job_sources reconciliation, and company/job metadata."""

from alembic import op
import sqlalchemy as sa

revision = "0010_hybrid_discovery"
down_revision = "0009_fresher_auth_remote"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "discovery_sources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(80), nullable=False, unique=True, index=True),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("source_type", sa.String(40), nullable=False),
        sa.Column("access_method", sa.String(80), nullable=False, server_default=""),
        sa.Column("status", sa.String(40), nullable=False, server_default="supported"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column("rate_limit", sa.String(80), nullable=False, server_default="polite"),
        sa.Column("last_run", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_success", sa.DateTime(timezone=True), nullable=True),
        sa.Column("jobs_found", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("companies_found", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
    )

    op.create_table(
        "job_sources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("job_id", sa.Integer(), nullable=False, index=True),
        sa.Column("source_provider", sa.String(80), nullable=False, index=True),
        sa.Column("source_type", sa.String(40), nullable=False, server_default="job_portal"),
        sa.Column("source_url", sa.String(1000), nullable=False),
        sa.Column("is_official", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("first_seen", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_verified", sa.DateTime(timezone=True), nullable=False),
    )

    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("source_type", sa.String(40), nullable=False, server_default="official_ats"))
        batch.add_column(sa.Column("industry", sa.String(100), nullable=False, server_default=""))

    with op.batch_alter_table("companies") as batch:
        batch.add_column(sa.Column("industry", sa.String(100), nullable=False, server_default=""))
        batch.add_column(sa.Column("company_size", sa.String(60), nullable=False, server_default=""))


def downgrade():
    with op.batch_alter_table("companies") as batch:
        batch.drop_column("company_size")
        batch.drop_column("industry")

    with op.batch_alter_table("jobs") as batch:
        batch.drop_column("industry")
        batch.drop_column("source_type")

    op.drop_table("job_sources")
    op.drop_table("discovery_sources")
