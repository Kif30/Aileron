"""Add Google OAuth user accounts, fresher eligibility, remote-India eligibility, and company regions."""

from alembic import op
import sqlalchemy as sa

revision = "0009_fresher_auth_remote"
down_revision = "0008_ai_agent"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("google_sub", sa.String(128), nullable=False, unique=True, index=True),
        sa.Column("email", sa.String(320), nullable=False, unique=True, index=True),
        sa.Column("name", sa.String(200), nullable=False, server_default=""),
        sa.Column("picture", sa.String(1000), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "user_sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True, index=True),
        sa.Column("user_id", sa.Integer(), nullable=False, index=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("fresher_category", sa.String(40), nullable=False, server_default="experience_unclear"))
        batch.add_column(sa.Column("is_fresher_friendly", sa.Boolean(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("remote_eligibility", sa.String(40), nullable=False, server_default="eligibility_unclear"))
        batch.add_column(sa.Column("eligible_countries", sa.String(400), nullable=False, server_default=""))
        batch.add_column(sa.Column("timezone_req", sa.String(200), nullable=False, server_default=""))
        batch.add_column(sa.Column("salary_min_lpa", sa.Float(), nullable=True))
        batch.add_column(sa.Column("salary_max_lpa", sa.Float(), nullable=True))
        batch.add_column(sa.Column("salary_currency", sa.String(16), nullable=False, server_default=""))

    with op.batch_alter_table("companies") as batch:
        batch.add_column(sa.Column("region", sa.String(60), nullable=False, server_default="other"))

    for tbl in ("resumes", "applications", "agent_conversations"):
        with op.batch_alter_table(tbl) as batch:
            batch.add_column(sa.Column("user_id", sa.Integer(), nullable=True, index=True))


def downgrade():
    for tbl in ("agent_conversations", "applications", "resumes"):
        with op.batch_alter_table(tbl) as batch:
            batch.drop_column("user_id")

    with op.batch_alter_table("companies") as batch:
        batch.drop_column("region")

    with op.batch_alter_table("jobs") as batch:
        for col in (
            "salary_currency", "salary_max_lpa", "salary_min_lpa",
            "timezone_req", "eligible_countries", "remote_eligibility",
            "is_fresher_friendly", "fresher_category",
        ):
            batch.drop_column(col)

    op.drop_table("user_sessions")
    op.drop_table("users")
