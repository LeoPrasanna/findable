"""deleted_saves: posts an import must not bring back

Revision ID: f6c9e3a52d18
Revises: e5b8d2f41c07
Create Date: 2026-12-26 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f6c9e3a52d18'
down_revision: Union[str, Sequence[str], None] = 'e5b8d2f41c07'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'deleted_saves',
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('post_hash', sa.String(), nullable=False),
        sa.PrimaryKeyConstraint('user_id', 'post_hash'),
    )
    # Locked down in the transaction that creates it. Why: see b3f1c7a20d94 (todos).
    if op.get_bind().dialect.name == 'postgresql':
        op.execute('ALTER TABLE deleted_saves ENABLE ROW LEVEL SECURITY')
        op.execute('ALTER TABLE deleted_saves FORCE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_table('deleted_saves')
