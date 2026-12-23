"""Add in-app listing notifications."""
from alembic import op
import sqlalchemy as sa
revision='0003_notifications';down_revision='0002_profile_settings_scans';branch_labels=None;depends_on=None
def upgrade():
    op.create_table('notifications',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('kind',sa.String(60),nullable=False),sa.Column('message',sa.String(800),nullable=False),sa.Column('job_id',sa.Integer()),sa.Column('read',sa.Boolean(),nullable=False),sa.Column('created',sa.DateTime(timezone=True),nullable=False))
def downgrade():op.drop_table('notifications')
