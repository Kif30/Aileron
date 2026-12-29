"""Add persistent tables for AI Agent conversations, messages, tool executions, and follow-up reminders."""

from alembic import op
import sqlalchemy as sa

revision = "0008_ai_agent"
down_revision = "0007_multimode_resumes_ats"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "agent_conversations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False, server_default="New conversation"),
        sa.Column("active_resume_id", sa.Integer(), nullable=True),
        sa.Column("job_mode", sa.String(32), nullable=False, server_default="all"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "agent_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("conversation_id", sa.Integer(), nullable=False, index=True),
        sa.Column("role", sa.String(24), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("tool_calls", sa.JSON(), nullable=True),
        sa.Column("pending_approval", sa.JSON(), nullable=True),
        sa.Column("model", sa.String(120), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "agent_tool_executions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("conversation_id", sa.Integer(), nullable=True, index=True),
        sa.Column("tool_name", sa.String(120), nullable=False, index=True),
        sa.Column("permission_level", sa.String(32), nullable=False, server_default="read_only"),
        sa.Column("arguments", sa.JSON(), nullable=True),
        sa.Column("result_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(32), nullable=False, server_default="completed"),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "followup_reminders",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("application_id", sa.Integer(), nullable=False, index=True),
        sa.Column("job_id", sa.Integer(), nullable=True),
        sa.Column("due_date", sa.String(40), nullable=False, server_default=""),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("followup_reminders")
    op.drop_table("agent_tool_executions")
    op.drop_table("agent_messages")
    op.drop_table("agent_conversations")
