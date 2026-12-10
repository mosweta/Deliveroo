# backend/app/services/auth_service.py
import re
import secrets
import hashlib
import logging
logger = logging.getLogger(__name__)
from datetime import datetime, timedelta, date

from flask import abort, current_app
from flask_jwt_extended import create_access_token, create_refresh_token

from app.extensions import db
from app.models.user import User
from app.models.driver import Driver
from app.models.otp import OTPCode
from app.models.password_reset import PasswordResetToken
from app.services.email_service import send_email_notification


def validate_password_strength(password: str):
    """Raise 400 if password doesn't meet the required rules."""
    if not password or len(password) < 8:
        abort(400, description="Password must be at least 8 characters long.")
    if not re.search(r"[A-Z]", password):
        abort(400, description="Password must contain at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        abort(400, description="Password must contain at least one lowercase letter.")
    if not re.search(r"[0-9]", password):
        abort(400, description="Password must contain at least one number.")
    if not re.search(r"[^A-Za-z0-9]", password):
        abort(400, description="Password must contain at least one special symbol.")


def generate_tokens_for_user(user):
    """Issue access + refresh JWTs for a user."""
    claims = {
        "email": user.email,
        "role": user.role,
        "full_name": user.full_name,
    }
    return (
        create_access_token(identity=user.id, additional_claims=claims),
        create_refresh_token(identity=user.id, additional_claims=claims),
    )


def register_user(user_data):
    """Register a new user. Creates Driver if role='driver'.

    Accepts a dict with common fields plus driver-specific fields if role='driver'.
    """
    email = (user_data.get('email') or '').strip().lower()
    first_name = (user_data.get('first_name') or '').strip()
    last_name = (user_data.get('last_name') or '').strip()
    phone_number = (user_data.get('phone_number') or '').strip()
    password = user_data.get('password')
    role = (user_data.get('role') or 'customer').strip().lower()

    if not all([first_name, last_name, email, phone_number, password]):
        abort(400, description="All fields are required")
    if role not in ('customer', 'driver'):
        abort(400, description="Role must be 'customer' or 'driver'")

    validate_password_strength(password)

    if User.query.filter_by(email=email).first():
        abort(409, description="An account already exists with this email")

    user = User(
        first_name=first_name,
        last_name=last_name,
        email=email,
        phone_number=phone_number,
        role=role,
        is_active=False,   # must activate via email
    )
    user.set_password(password)
    db.session.add(user)
    db.session.flush()

    if role == 'driver':
        try:
            vehicle_type = (user_data.get('vehicle_type') or '').strip().lower()
            plate = (user_data.get('plate') or '').strip().upper()
            license_number = (user_data.get('license_number') or '').strip()
            vehicle_model = (user_data.get('vehicle_model') or '').strip() or None
            license_expiry_raw = user_data.get('license_expiry')
            insurance_expiry_raw = user_data.get('insurance_expiry')

            if not vehicle_type:
                abort(400, description="Vehicle type is required for drivers")
            if vehicle_type not in ('motorcycle', 'bicycle', 'car', 'van'):
                abort(400, description="Vehicle type must be motorcycle, bicycle, car, or van")
            if not plate:
                abort(400, description="Plate number is required")
            if not license_number:
                abort(400, description="License number is required")
            if not license_expiry_raw or not insurance_expiry_raw:
                abort(400, description="License and insurance expiry dates are required")

            def parse_date(s):
                if isinstance(s, date):
                    return s
                return datetime.strptime(s, '%Y-%m-%d').date()

            license_exp = parse_date(license_expiry_raw)
            insurance_exp = parse_date(insurance_expiry_raw)
            today = date.today()

            if license_exp < today:
                abort(400, description="Your driver's license has expired")
            if insurance_exp < today:
                abort(400, description="Your insurance has expired")

            if Driver.query.filter_by(plate=plate).first():
                db.session.rollback()
                abort(409, description="A driver is already registered with this plate number")

            driver = Driver(
                user_id=user.id,
                vehicle_type=vehicle_type,
                vehicle_model=vehicle_model,
                plate=plate,
                license_number=license_number,
                license_expiry=license_exp,
                insurance_expiry=insurance_exp,
                kyc_status='pending',
                status='offline',
            )
            db.session.add(driver)

        except ValueError:
            db.session.rollback()
            abort(400, description="Invalid date format. Use YYYY-MM-DD")
        except Exception:
            db.session.rollback()
            raise

    db.session.commit()
    return user


def login_user(email, password):
    """Authenticate user and generate access + refresh tokens.

    NOTE: this no longer checks is_active or MFA. That's done in the route.
    Returns (access_token, refresh_token, user).
    """
    user = User.query.filter_by(email=(email or '').strip().lower()).first()
    if not user or not user.check_password(password):
        abort(401, description="Invalid email or password")

    access, refresh = generate_tokens_for_user(user)
    return access, refresh, user


def get_user_by_id(user_id):
    user = User.query.get(user_id)
    if not user:
        abort(404, description="User not found")
    return user


# ============================================================================
# ACTIVATION
# ============================================================================

def generate_activation_token(user):
    """Create a token, store its hash, email the activation link."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    row = PasswordResetToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.utcnow() + timedelta(hours=24),
    )
    db.session.add(row)
    db.session.commit()

    frontend_url = current_app.config.get("FRONTEND_URL")
    activation_link = f"{frontend_url}/activate?token={raw_token}"

    send_email_notification(
        to_email=user.email,
        subject="Activate your Deliveroo Account",
        body=(
            f"Hi {user.first_name},\n\n"
            f"Welcome to Deliveroo. Click the link below to activate your account:\n\n"
            f"{activation_link}\n\n"
            f"This link expires in 24 hours.\n\n"
            f"If you didn't create this account, please ignore this email."
        ),
    )


def activate_user_by_token(raw_token):
    """Consume an activation token and set user.is_active = True."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    row = PasswordResetToken.query.filter_by(token_hash=token_hash, used_at=None).first()
    if not row or row.expires_at < datetime.utcnow():
        abort(400, description="Invalid or expired activation link")

    user = User.query.get(row.user_id)
    if not user:
        abort(404, description="User not found")

    user.is_active = True
    row.used_at = datetime.utcnow()
    db.session.commit()
    return user


# ============================================================================
# MFA (Email OTP)
# ============================================================================

def generate_mfa_otp(user):
    """Generate 6-digit OTP, hash it, store it, and email it."""
    raw_otp = f"{secrets.randbelow(1000000):06d}"
    otp_hash = hashlib.sha256(raw_otp.encode()).hexdigest()

    # Invalidate any unused OTPs for this user
    OTPCode.query.filter_by(user_id=user.id, purpose="mfa", used_at=None).delete()

    row = OTPCode(
        user_id=user.id,
        code_hash=otp_hash,
        purpose="mfa",
        expires_at=datetime.utcnow() + timedelta(minutes=10),
    )
    db.session.add(row)
    db.session.commit()

    send_email_notification(
        to_email=user.email,
        subject="Your Deliveroo Login Code",
        body=(
            f"Your one-time login code is:\n\n"
            f"    {raw_otp}\n\n"
            f"This code expires in 10 minutes. If you didn't try to log in, "
            f"please change your password immediately."
        ),
    )


def verify_mfa_otp(user_id, raw_otp):
    """Return True if the OTP is valid and unused."""
    clean = str(raw_otp or "").strip()
    otp_hash = hashlib.sha256(clean.encode()).hexdigest()
    
    row = OTPCode.query.filter_by(
        user_id=user_id, code_hash=otp_hash, purpose="mfa", used_at=None
    ).first()
    if not row or row.expires_at < datetime.utcnow():
        return False
    row.used_at = datetime.utcnow()
    db.session.commit()
    return True