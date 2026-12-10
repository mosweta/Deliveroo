# backend/app/models/driver.py
import uuid
from datetime import datetime, date
from sqlalchemy import func

from app.extensions import db


class Driver(db.Model):
    """Driver-specific profile + operational state.

    One-to-one with User (user_id is both the FK and the PK).
    Created only when a User registers with role='driver'.
    """
    __tablename__ = "drivers"

    user_id = db.Column(
        db.String(36),
        db.ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )

    # --- Vehicle Identity (Required at registration) ---
    vehicle_type = db.Column(db.String(20), nullable=False)
    vehicle_model = db.Column(db.String(100), nullable=True)
    plate = db.Column(db.String(20), nullable=False, unique=True, index=True)

    # --- Compliance (Required by law) ---
    license_number = db.Column(db.String(50), nullable=False)
    license_expiry = db.Column(db.Date, nullable=False)
    insurance_expiry = db.Column(db.Date, nullable=False)

    # --- KYC Status & Documents (CHANGED: new block) ---
    kyc_status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    # 'pending' | 'approved' | 'rejected' | 'suspended'
    kyc_rejection_reason = db.Column(db.Text, nullable=True)
    kyc_submitted_at = db.Column(db.DateTime, default=datetime.utcnow)
    kyc_reviewed_at = db.Column(db.DateTime, nullable=True)
    kyc_reviewed_by = db.Column(db.String(36), db.ForeignKey("users.id"), nullable=True)

    license_document_url = db.Column(db.String(500), nullable=True)
    insurance_document_url = db.Column(db.String(500), nullable=True)
    id_document_url = db.Column(db.String(500), nullable=True)

    # --- Operational State ---
    status = db.Column(db.String(20), nullable=False, default="offline", index=True)
    # status: 'available' | 'busy' | 'on_break' | 'offline'

    # --- Performance ---
    rating = db.Column(db.Float, nullable=True, default=5.0)
    deliveries = db.Column(db.Integer, nullable=False, default=0)

    # --- Settings ---
    bio = db.Column(db.Text, nullable=True)

    # --- Timestamps ---
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    # CHANGED: specify foreign_keys so SQLAlchemy knows which FK to use
    # (there are two: user_id and kyc_reviewed_by, both to users.id)
    user = db.relationship(
        "User",
        foreign_keys=[user_id],
        back_populates="driver_profile",
        uselist=False,
    )
    reviewer = db.relationship(
        "User",
        foreign_keys=[kyc_reviewed_by],
        uselist=False,
    )
    assigned_parcels = db.relationship(
        "Parcel",
        foreign_keys="Parcel.rider_id",
        back_populates="rider",
        lazy=True,
    )

    @property
    def total_earnings(self):
        """Sum of the delivery price for all delivered parcels."""
        from app.models.parcel import Parcel
        result = (
            db.session.query(func.coalesce(func.sum(Parcel.price), 0.0))
            .filter(Parcel.rider_id == self.user_id, Parcel.status == 'Delivered')
            .scalar()
        )
        return round(float(result or 0.0), 2)

    @property
    def is_approved(self):
        """Can this driver accept deliveries right now?

        Requires KYC approval and both license + insurance unexpired.
        """
        return (
            self.kyc_status == "approved"
            and self.insurance_expiry >= date.today()
            and self.license_expiry >= date.today()
        )

    def to_dict(self):
        return {
            "user_id": self.user_id,
            "vehicle_type": self.vehicle_type,
            "vehicle_model": self.vehicle_model,
            "plate": self.plate,
            "license_number": self.license_number,
            "license_expiry": self.license_expiry.isoformat() if self.license_expiry else None,
            "insurance_expiry": self.insurance_expiry.isoformat() if self.insurance_expiry else None,
            "kyc_status": self.kyc_status,
            "kyc_rejection_reason": self.kyc_rejection_reason,
            "status": self.status,
            "rating": self.rating,
            "deliveries": self.deliveries,
            "total_earnings": self.total_earnings,
            "bio": self.bio,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<Driver {self.user_id} plate={self.plate} kyc={self.kyc_status} status={self.status}>"