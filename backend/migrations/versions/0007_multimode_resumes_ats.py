"""Add multi-mode job classification, multiple resume library, resume matches, and ATS optimizations."""

from alembic import op
import sqlalchemy as sa

revision = "0007_multimode_resumes_ats"
down_revision = "0006_discovery_upgrade"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("job_category", sa.String(32), nullable=False, server_default="technical"))

    with op.batch_alter_table("applications") as batch:
        batch.add_column(sa.Column("resume_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("resume_version_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("resume_name", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("cover_letter", sa.Text(), nullable=False, server_default=""))

    with op.batch_alter_table("resume_versions") as batch:
        batch.add_column(sa.Column("resume_id", sa.Integer(), nullable=True))

    op.create_table(
        "resumes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("category", sa.String(100), nullable=False, server_default="General"),
        sa.Column("job_category", sa.String(32), nullable=False, server_default="technical"),
        sa.Column("filename", sa.String(255), nullable=False, server_default=""),
        sa.Column("file_path", sa.String(600), nullable=False, server_default=""),
        sa.Column("mime_type", sa.String(120), nullable=False, server_default=""),
        sa.Column("raw_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("email", sa.String(320), nullable=False, server_default=""),
        sa.Column("phone", sa.String(80), nullable=False, server_default=""),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("skills", sa.JSON(), nullable=True),
        sa.Column("tools", sa.JSON(), nullable=True),
        sa.Column("projects", sa.JSON(), nullable=True),
        sa.Column("experience", sa.JSON(), nullable=True),
        sa.Column("education", sa.JSON(), nullable=True),
        sa.Column("certifications", sa.JSON(), nullable=True),
        sa.Column("achievements", sa.JSON(), nullable=True),
        sa.Column("domain_experience", sa.JSON(), nullable=True),
        sa.Column("evidence_map", sa.JSON(), nullable=True),
        sa.Column("completeness", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "resume_job_matches",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resume_id", sa.Integer(), nullable=False, index=True),
        sa.Column("job_id", sa.Integer(), nullable=False, index=True),
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("technical_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("role_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("location_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("experience_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("semantic_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("matched_skills", sa.JSON(), nullable=True),
        sa.Column("missing_required_skills", sa.JSON(), nullable=True),
        sa.Column("missing_preferred_skills", sa.JSON(), nullable=True),
        sa.Column("eligibility_warnings", sa.JSON(), nullable=True),
        sa.Column("explanation", sa.Text(), nullable=False, server_default=""),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("resume_id", "job_id", name="uq_resume_job_match"),
    )

    op.create_table(
        "ats_optimizations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resume_id", sa.Integer(), nullable=False, index=True),
        sa.Column("job_id", sa.Integer(), nullable=True, index=True),
        sa.Column("job_title", sa.String(300), nullable=False, server_default=""),
        sa.Column("job_company", sa.String(180), nullable=False, server_default=""),
        sa.Column("job_description", sa.Text(), nullable=False, server_default=""),
        sa.Column("analysis", sa.JSON(), nullable=True),
        sa.Column("suggestions", sa.JSON(), nullable=True),
        sa.Column("required_coverage", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("preferred_coverage", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("optimization_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("ats_optimizations")
    op.drop_table("resume_job_matches")
    op.drop_table("resumes")

    with op.batch_alter_table("resume_versions") as batch:
        batch.drop_column("resume_id")

    with op.batch_alter_table("applications") as batch:
        for col in ("cover_letter", "resume_name", "resume_version_id", "resume_id"):
            batch.drop_column(col)

    with op.batch_alter_table("jobs") as batch:
        batch.drop_column("job_category")
