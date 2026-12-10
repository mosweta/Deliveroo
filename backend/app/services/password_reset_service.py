import secrets
import hashlib
from datetime import datetime, timedelta
from flask import current_app

from app.extensions import db
from app.models.user import User
from app.models.password_reset import PasswordResetToken
from app.services.email_service import send_email_notification
from app.models.token_blocklist import TokenBlocklist # Optional, for full logout

def request_password_reset(email: str) -> bool:
    """
    Generates a reset token for the user and sends the email.
    Returns True if the user exists and email was sent, False otherwise.
    (Note: Routes should return 200 regardless, to prevent email enumeration).
    """
    user = User.query.filter_by(email=email.strip().lower()).first()
    if not user:
        return False

    # 1. Generate a secure random string for the URL
    raw_token = secrets.token_urlsafe(32)
    
    # 2. Hash it and store the hash in the DB
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    
    # 3. Create the DB record
    reset_row = PasswordResetToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.utcnow() + timedelta(hours=1)
    )
    db.session.add(reset_row)
    db.session.commit()

    # 4. Send the email
    frontend_url = current_app.config.get("FRONTEND_URL", "http://localhost:5173")
    reset_link = f"{frontend_url}/reset-password?token={raw_token}"
    
    send_email_notification(
        to_email=user.email,
        subject="Reset your Deliveroo Password",
        body=(
            f"Hi {user.first_name},\n\n"
            f"Click the link below to reset your password. This link expires in 1 hour.\n\n"
            f"{reset_link}\n\n"
            f"If you didn't request this, you can safely ignore this email."
        )
    )
    
    return True


def reset_password(raw_token: str, new_password: str) -> tuple[bool, str]:
    """
    Validates the token and updates the user's password.
    Returns (success_bool, message_str).
    """
    if not raw_token or not new_password:
        return False, "Token and new password are required"

    if len(new_password) < 8:
        return False, "Password must be at least 8 characters"

    # 1. Hash the incoming token and look it up
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    reset_row = PasswordResetToken.query.filter_by(
        token_hash=token_hash, 
        used_at=None
    ).first()

    # 2. Validate existence and expiry
    if not reset_row:
        return False, "Invalid or already used reset token"
    
    if reset_row.expires_at < datetime.utcnow():
        return False, "Reset token has expired. Please request a new one."

    # 3. Update the user's password
    user = User.query.get(reset_row.user_id)
    if not user:
        return False, "User not found"

    user.set_password(new_password)
    
    # 4. Mark token as used
    reset_row.used_at = datetime.utcnow()
    
    # Optional: Revoke all existing sessions for this user for security.
    # If you want to do this, you'd loop through active tokens or add a 'token_version' 
    # to the User model. For now, just committing the new password is fine.
    
    db.session.commit()
    return True, "Password updated successfully"