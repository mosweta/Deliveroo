"""add drivers table and update relationships

Revision ID: d018cddee5f2
Revises: 25057ba00e12
Create Date: 2026-12-10 16:03:22.967109

"""
from alembic import op
import sqlalchemy as sa


revision = 'd018cddee5f2'
down_revision = '25057ba00e12'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Create the drivers table
    op.create_table('drivers',
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('vehicle_type', sa.String(length=20), nullable=False),
        sa.Column('vehicle_model', sa.String(length=100), nullable=True),
        sa.Column('plate', sa.String(length=20), nullable=False),
        sa.Column('license_number', sa.String(length=50), nullable=False),
        sa.Column('insurance_expiry', sa.Date(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('rating', sa.Float(), nullable=True),
        sa.Column('deliveries', sa.Integer(), nullable=False),
        sa.Column('bio', sa.Text(), nullable=True),
        sa.Column('license_expiry', sa.Date(), nullable=True),
        sa.Column('insurance_document_url', sa.String(length=500), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id')
    )
    with op.batch_alter_table('drivers', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_drivers_plate'), ['plate'], unique=True)
        batch_op.create_index(batch_op.f('ix_drivers_status'), ['status'], unique=False)

    # 2. BACKFILL — MOVE EXISTING DRIVERS FROM users INTO drivers
    # This is what Alembic couldn't autogenerate. Without it, the FK swap fails.
    op.execute("""
        INSERT INTO drivers (
            user_id, vehicle_type, vehicle_model, plate,
            license_number, insurance_expiry,
            status, rating, deliveries
        )
        SELECT
            id,
            'motorcycle',                                 -- safe default for Kenyan couriers
            NULL,                                         -- vehicle_model didn't exist before
            COALESCE(NULLIF(plate, ''), 'UNKNOWN-' || substr(id::text, 1, 8)),
            'PENDING_KYC',                                -- placeholder; driver updates later
            CURRENT_DATE + INTERVAL '1 year',             -- placeholder; driver updates later
            COALESCE(NULLIF(status, ''), 'Available'),
            COALESCE(rating, 5.0),
            COALESCE(deliveries, 0)
        FROM users
        WHERE role = 'driver'
    """)

    # 3. SAFETY NET — null out any parcels whose rider isn't a driver.
    # Your data has all 5 on real drivers, so this does nothing. But if there
    # were stale assignments (e.g. someone assigned to a customer), this
    # unassigns them rather than failing the FK creation.
    op.execute("""
        UPDATE parcels
        SET rider_id = NULL
        WHERE rider_id IS NOT NULL
          AND rider_id NOT IN (SELECT user_id FROM drivers)
    """)

    # 4. Swap the FK on parcels
    with op.batch_alter_table('parcels', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_parcels_rider_id'), ['rider_id'], unique=False)
        batch_op.drop_constraint(batch_op.f('parcels_rider_id_fkey'), type_='foreignkey')
        batch_op.create_foreign_key('fk_parcel_rider', 'drivers', ['rider_id'], ['user_id'], ondelete='SET NULL')

    # 5. Drop old columns from users
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('vehicle')
        batch_op.drop_column('plate')
        batch_op.drop_column('rating')
        batch_op.drop_column('deliveries')
        batch_op.drop_column('status')


def downgrade():
    # Restore the old columns on users
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('status', sa.VARCHAR(length=20), autoincrement=False, nullable=True))
        batch_op.add_column(sa.Column('deliveries', sa.INTEGER(), autoincrement=False, nullable=True))
        batch_op.add_column(sa.Column('rating', sa.DOUBLE_PRECISION(precision=53), autoincrement=False, nullable=True))
        batch_op.add_column(sa.Column('plate', sa.VARCHAR(length=20), autoincrement=False, nullable=True))
        batch_op.add_column(sa.Column('vehicle', sa.VARCHAR(length=100), autoincrement=False, nullable=True))

    # Backfill users columns from drivers before dropping the drivers table
    op.execute("""
        UPDATE users u
        SET
            vehicle = COALESCE(d.vehicle_type, 'motorcycle'),
            plate   = d.plate,
            status  = d.status,
            rating  = d.rating,
            deliveries = d.deliveries
        FROM drivers d
        WHERE u.id = d.user_id
    """)

    # Restore the old FK on parcels
    with op.batch_alter_table('parcels', schema=None) as batch_op:
        batch_op.drop_constraint('fk_parcel_rider', type_='foreignkey')
        batch_op.create_foreign_key(batch_op.f('parcels_rider_id_fkey'), 'users', ['rider_id'], ['id'])
        batch_op.drop_index(batch_op.f('ix_parcels_rider_id'))

    with op.batch_alter_table('drivers', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_drivers_status'))
        batch_op.drop_index(batch_op.f('ix_drivers_plate'))

    op.drop_table('drivers')