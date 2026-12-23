"""Add candidate profile, settings, scan runs and watchlist."""
from alembic import op
import sqlalchemy as sa
revision='0002_profile_settings_scans';down_revision='0001_initial';branch_labels=None;depends_on=None
def upgrade():
    op.add_column('companies',sa.Column('watchlisted',sa.Boolean(),nullable=False,server_default=sa.false()))
    op.create_table('candidate_profile',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('name',sa.String(180),nullable=False),sa.Column('email',sa.String(320),nullable=False),sa.Column('phone',sa.String(80),nullable=False),sa.Column('summary',sa.Text(),nullable=False),sa.Column('skills',sa.JSON(),nullable=False),sa.Column('education',sa.JSON(),nullable=False),sa.Column('experience',sa.JSON(),nullable=False),sa.Column('projects',sa.JSON(),nullable=False),sa.Column('certifications',sa.JSON(),nullable=False),sa.Column('source_resume',sa.String(255),nullable=False),sa.Column('updated',sa.DateTime(timezone=True),nullable=False))
    op.create_table('settings',sa.Column('key',sa.String(120),primary_key=True),sa.Column('value',sa.JSON(),nullable=False),sa.Column('updated',sa.DateTime(timezone=True),nullable=False))
    op.create_table('scan_runs',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('started',sa.DateTime(timezone=True),nullable=False),sa.Column('finished',sa.DateTime(timezone=True)),sa.Column('status',sa.String(30),nullable=False),sa.Column('companies_scanned',sa.Integer(),nullable=False),sa.Column('new_jobs',sa.Integer(),nullable=False),sa.Column('errors',sa.JSON(),nullable=False))
def downgrade():
    op.drop_table('scan_runs');op.drop_table('settings');op.drop_table('candidate_profile');op.drop_column('companies','watchlisted')
