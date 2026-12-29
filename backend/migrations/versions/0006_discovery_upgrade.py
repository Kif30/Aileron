"""Add discovery metadata, company scan logs, and resume version history."""

from alembic import op
import sqlalchemy as sa

revision = "0006_discovery_upgrade"
down_revision = "0005_discovery_health"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("companies") as batch:
        batch.add_column(sa.Column("logo_url", sa.String(800), nullable=False, server_default=""))
        batch.add_column(sa.Column("discovery_source", sa.String(120), nullable=False, server_default="manual"))
        batch.add_column(sa.Column("last_error", sa.Text(), nullable=False, server_default=""))
        batch.add_column(sa.Column("last_successful_scan", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("integration_health", sa.String(40), nullable=False, server_default="unknown"))
        batch.add_column(sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))

    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("apply_url", sa.String(1000), nullable=False, server_default=""))
        batch.add_column(sa.Column("required_skills", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("preferred_skills", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("education_requirements", sa.String(500), nullable=False, server_default=""))
        batch.add_column(sa.Column("salary", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("original_source", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("updated_at_source", sa.DateTime(timezone=True), nullable=True))

    with op.batch_alter_table("scan_runs") as batch:
        batch.add_column(sa.Column("companies_discovered", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("companies_verified", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("source_results", sa.JSON(), nullable=True))

    op.create_table(
        "company_scan_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("scan_run_id", sa.Integer(), nullable=True, index=True),
        sa.Column("company_id", sa.Integer(), nullable=False, index=True),
        sa.Column("company_name", sa.String(180), nullable=False),
        sa.Column("ats", sa.String(80), nullable=False, server_default="unknown"),
        sa.Column("method", sa.String(80), nullable=False, server_default=""),
        sa.Column("status", sa.String(30), nullable=False, server_default="running"),
        sa.Column("jobs_found", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("new_jobs", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_jobs", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("closed_jobs", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error", sa.Text(), nullable=False, server_default=""),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "resume_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("job_id", sa.Integer(), nullable=True, index=True),
        sa.Column("source_filename", sa.String(255), nullable=False, server_default=""),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("skills", sa.JSON(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("mode", sa.String(40), nullable=False, server_default="upload"),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("resume_versions")
    op.drop_table("company_scan_logs")

    with op.batch_alter_table("scan_runs") as batch:
        for col in ("source_results", "companies_verified", "companies_discovered"):
            batch.drop_column(col)

    with op.batch_alter_table("jobs") as batch:
        for col in (
            "updated_at_source", "original_source", "salary",
            "education_requirements", "preferred_skills", "required_skills", "apply_url",
        ):
            batch.drop_column(col)

    with op.batch_alter_table("companies") as batch:
        for col in (
            "created_at", "integration_health", "last_successful_scan",
            "last_error", "discovery_source", "logo_url",
        ):
            batch.drop_column(col)
