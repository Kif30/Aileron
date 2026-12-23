"""Persist normalized job metadata and scan diagnostics."""
from alembic import op
import sqlalchemy as sa

revision='0005_discovery_health'
down_revision='0004_company_website'
branch_labels=None
depends_on=None

def upgrade():
    with op.batch_alter_table('jobs') as batch:
        batch.add_column(sa.Column('employment_type',sa.String(100),nullable=False,server_default=''))
        batch.add_column(sa.Column('experience_requirements',sa.String(500),nullable=False,server_default=''))
        batch.add_column(sa.Column('workplace_type',sa.String(80),nullable=False,server_default=''))
        batch.add_column(sa.Column('posted_at',sa.DateTime(timezone=True),nullable=True))
        batch.add_column(sa.Column('last_seen',sa.DateTime(timezone=True),nullable=True))
    with op.batch_alter_table('scan_runs') as batch:
        batch.add_column(sa.Column('fetched_jobs',sa.Integer(),nullable=False,server_default='0'))
        batch.add_column(sa.Column('updated_jobs',sa.Integer(),nullable=False,server_default='0'))
        batch.add_column(sa.Column('closed_jobs',sa.Integer(),nullable=False,server_default='0'))
        batch.add_column(sa.Column('retries',sa.Integer(),nullable=False,server_default='0'))

def downgrade():
    with op.batch_alter_table('scan_runs') as batch:
        for col in ('retries','closed_jobs','updated_jobs','fetched_jobs'): batch.drop_column(col)
    with op.batch_alter_table('jobs') as batch:
        for col in ('last_seen','posted_at','workplace_type','experience_requirements','employment_type'): batch.drop_column(col)
