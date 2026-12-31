"""Add strict fresher evidence, mandatory/preferred experience, feed classification, and source performance metrics."""

from alembic import op
import sqlalchemy as sa

revision = "0011_quality_overhaul"
down_revision = "0010_hybrid_discovery"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("mandatory_experience", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("preferred_experience", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("fresher_evidence", sa.Text(), nullable=False, server_default=""))
        batch.add_column(sa.Column("remote_evidence", sa.Text(), nullable=False, server_default=""))
        batch.add_column(sa.Column("feed_bucket", sa.String(32), nullable=False, server_default="needs_review"))
        batch.add_column(sa.Column("is_stale", sa.Boolean(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("responsibilities", sa.Text(), nullable=False, server_default=""))

    with op.batch_alter_table("discovery_sources") as batch:
        batch.add_column(sa.Column("searches_executed", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("unique_jobs", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("fresher_jobs", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("relevant_jobs", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("duplicates_merged", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("failed_requests", sa.Integer(), nullable=False, server_default="0"))


def downgrade():
    with op.batch_alter_table("discovery_sources") as batch:
        for col in (
            "failed_requests", "duplicates_merged", "relevant_jobs",
            "fresher_jobs", "unique_jobs", "searches_executed",
        ):
            batch.drop_column(col)

    with op.batch_alter_table("jobs") as batch:
        for col in (
            "responsibilities", "is_stale", "feed_bucket",
            "remote_evidence", "fresher_evidence",
            "preferred_experience", "mandatory_experience",
        ):
            batch.drop_column(col)
