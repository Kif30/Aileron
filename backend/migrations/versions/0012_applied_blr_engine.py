"""Additive migration: applied-job deduplication keys, applied_at timestamp, and Bengaluru company metadata."""

from alembic import op
import sqlalchemy as sa

revision = "0012_applied_blr_engine"
down_revision = "0011_quality_overhaul"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("companies") as batch:
        batch.add_column(sa.Column("company_stage", sa.String(40), nullable=False, server_default="unknown"))
        batch.add_column(sa.Column("employee_range", sa.String(40), nullable=False, server_default=""))
        batch.add_column(sa.Column("founding_year", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("locality", sa.String(120), nullable=False, server_default=""))
        batch.add_column(sa.Column("bengaluru_verified", sa.Boolean(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("bengaluru_evidence", sa.Text(), nullable=False, server_default=""))
        batch.add_column(sa.Column("careers_status", sa.String(40), nullable=False, server_default="verification_pending"))
        batch.add_column(sa.Column("source_provenance", sa.JSON(), nullable=False, server_default="[]"))
        batch.add_column(sa.Column("next_scan_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("consecutive_failures", sa.Integer(), nullable=False, server_default="0"))

    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("requisition_id", sa.String(160), nullable=False, server_default=""))
        batch.add_column(sa.Column("canonical_domain", sa.String(255), nullable=False, server_default=""))
        batch.add_column(sa.Column("canonical_apply_url", sa.String(1000), nullable=False, server_default=""))
        batch.create_index("ix_jobs_requisition_id", ["requisition_id"])
        batch.create_index("ix_jobs_canonical_domain", ["canonical_domain"])

    with op.batch_alter_table("applications") as batch:
        batch.add_column(sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    with op.batch_alter_table("applications") as batch:
        batch.drop_column("applied_at")

    with op.batch_alter_table("jobs") as batch:
        batch.drop_index("ix_jobs_canonical_domain")
        batch.drop_index("ix_jobs_requisition_id")
        batch.drop_column("canonical_apply_url")
        batch.drop_column("canonical_domain")
        batch.drop_column("requisition_id")

    with op.batch_alter_table("companies") as batch:
        for col in (
            "consecutive_failures",
            "next_scan_at",
            "source_provenance",
            "careers_status",
            "bengaluru_evidence",
            "bengaluru_verified",
            "locality",
            "founding_year",
            "employee_range",
            "company_stage",
        ):
            batch.drop_column(col)
