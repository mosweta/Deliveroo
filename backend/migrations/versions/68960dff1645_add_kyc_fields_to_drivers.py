"""add KYC fields to drivers

Revision ID: 68960dff1645
Revises: fb5302a23217
Create Date: 2026-12-10 19:57:50.421126

"""
from alembic import op
import sqlalchemy as sa


revision = '68960dff1645'
down_revision = 'fb5302a23217'
branch_labels = None
depends_on = None


def upgrade():
    # --- Step 1: Add all KYC columns as NULLABLE ---
    # We cannot add a NOT NULL column to a table that already has rows
    # without a default. So add them nullable first, then backfill, then
    # enforce NOT NULL where required.
    with op.batch_alter_table('drivers', schema=None) as batch_op:
        batch_op.add_column(sa.Column('kyc_status', sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column('kyc_rejection_reason', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('kyc_submitted_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('kyc_reviewed_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('kyc_reviewed_by', sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column('license_document_url', sa.String(length=500), nullable=True))
        batch_op.add_column(sa.Column('id_document_url', sa.String(length=500), nullable=True))

    # --- Step 2: Backfill existing drivers ---
    # Existing drivers (created before KYC existed) are set to 'pending'
    # so an admin can review them. They were created with a placeholder
    # license number and expiry, and have no documents uploaded yet.
    op.execute("UPDATE drivers SET kyc_status = 'pending' WHERE kyc_status IS NULL")
    op.execute("UPDATE drivers SET kyc_submitted_at = NOW() WHERE kyc_submitted_at IS NULL")

    # Safety: ensure no NULL license_expiry before making it NOT NULL
    op.execute(
        "UPDATE drivers SET license_expiry = CURRENT_DATE + INTERVAL '1 year' "
        "WHERE license_expiry IS NULL"
    )

    # --- Step 3: Enforce NOT NULL + add index + FK ---
    with op.batch_alter_table('drivers', schema=None) as batch_op:
        batch_op.alter_column(
            'kyc_status',
            existing_type=sa.String(length=20),
            nullable=False,
            server_default=sa.text("'pending'"),
        )
        batch_op.alter_column(
            'license_expiry',
            existing_type=sa.Date(),
            nullable=False,
        )
        batch_op.create_index(
            batch_op.f('ix_drivers_kyc_status'), ['kyc_status'], unique=False
        )
        # Name the FK explicitly so downgrade can drop it reliably
        batch_op.create_foreign_key(
            'fk_drivers_kyc_reviewed_by',
            'users',
            ['kyc_reviewed_by'],
            ['id'],
        )


def downgrade():
    with op.batch_alter_table('drivers', schema=None) as batch_op:
        batch_op.drop_constraint('fk_drivers_kyc_reviewed_by', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_drivers_kyc_status'))
        batch_op.alter_column(
            'license_expiry',
            existing_type=sa.Date(),
            nullable=True,
        )
        batch_op.drop_column('id_document_url')
        batch_op.drop_column('license_document_url')
        batch_op.drop_column('kyc_reviewed_by')
        batch_op.drop_column('kyc_reviewed_at')
        batch_op.drop_column('kyc_submitted_at')
        batch_op.drop_column('kyc_rejection_reason')
        batch_op.drop_column('kyc_status')