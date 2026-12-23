"""Separate the company site from its hosted ATS board URL."""
from alembic import op
import sqlalchemy as sa
revision='0004_company_website';down_revision='0003_notifications';branch_labels=None;depends_on=None
def upgrade():op.add_column('companies',sa.Column('official_website',sa.String(800),nullable=False,server_default=''))
def downgrade():op.drop_column('companies','official_website')
