"""Create initial company, job and application tables."""
from alembic import op
import sqlalchemy as sa
revision='0001_initial';down_revision=None;branch_labels=None;depends_on=None
def upgrade():
    op.create_table('companies',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('name',sa.String(180),nullable=False),sa.Column('domain',sa.String(255),nullable=False),sa.Column('careers_url',sa.String(800),nullable=False),sa.Column('ats',sa.String(80),nullable=False),sa.Column('verification',sa.String(40),nullable=False),sa.Column('evidence',sa.Text(),nullable=False),sa.Column('last_scan',sa.DateTime(timezone=True)))
    op.create_index('ix_companies_name','companies',['name'],unique=True)
    op.create_table('jobs',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('source_id',sa.String(300),nullable=False),sa.Column('title',sa.String(300),nullable=False),sa.Column('company',sa.String(180),nullable=False),sa.Column('location',sa.String(300),nullable=False),sa.Column('description',sa.Text(),nullable=False),sa.Column('url',sa.String(1000),nullable=False),sa.Column('ats',sa.String(80),nullable=False),sa.Column('fingerprint',sa.String(64),nullable=False),sa.Column('first_seen',sa.DateTime(timezone=True),nullable=False),sa.Column('updated',sa.DateTime(timezone=True),nullable=False),sa.Column('active',sa.Boolean(),nullable=False))
    for col in ('source_id','title','company','fingerprint'):op.create_index('ix_jobs_'+col,'jobs',[col],unique=(col=='source_id'))
    op.create_table('applications',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('job_id',sa.Integer(),nullable=False),sa.Column('status',sa.String(40),nullable=False),sa.Column('notes',sa.Text(),nullable=False),sa.Column('created',sa.DateTime(timezone=True),nullable=False),sa.Column('updated',sa.DateTime(timezone=True),nullable=False))
    op.create_index('ix_applications_job_id','applications',['job_id'])
def downgrade():
    op.drop_table('applications');op.drop_table('jobs');op.drop_table('companies')
