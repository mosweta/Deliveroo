"""add user activation and otp codes

Revision ID: fb5302a23217
Revises: d018cddee5f2
Create Date: 2026-12-10 19:08:51.356530

"""
from alembic import op
import sqlalchemy as sa


revision = 'fb5302a23217'
down_revision = 'd018cddee5f2'
branch_labels = None
depends_on = None


def upgrade():
    # Create otp_codes table (unchanged)
    op.create_table('otp_codes',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('code_hash', sa.String(length=64), nullable=False),
        sa.Column('purpose', sa.String(length=20), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('used_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('otp_codes', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_otp_codes_user_id'), ['user_id'], unique=False)

    # CHANGED: three-step pattern for is_active and mfa_enabled
    # 1. Add as nullable (so existing rows don't violate NOT NULL)
    op.add_column('users', sa.Column('is_active', sa.Boolean(), nullable=True))
    op.add_column('users', sa.Column('mfa_enabled', sa.Boolean(), nullable=True))
    
    # 2. Backfill existing rows.
    #    - is_active = TRUE  → existing demo users can still log in
    #    - mfa_enabled = FALSE → existing demo users skip MFA (they don't
    #      have email access configured in the demo)
    op.execute("UPDATE users SET is_active = TRUE WHERE is_active IS NULL")
    op.execute("UPDATE users SET mfa_enabled = FALSE WHERE mfa_enabled IS NULL")
    
    # 3. Enforce NOT NULL with a server default for future inserts
    op.alter_column(
        'users', 'is_active',
        existing_type=sa.Boolean(),
        nullable=False,
        server_default=sa.text('true'),
    )
    op.alter_column(
        'users', 'mfa_enabled',
        existing_type=sa.Boolean(),
        nullable=False,
        server_default=sa.text('false'),
    )


def downgrade():
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('mfa_enabled')
        batch_op.drop_column('is_active')

    with op.batch_alter_table('otp_codes', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_otp_codes_user_id'))

    op.drop_table('otp_codes')