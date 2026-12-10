import uuid
import secrets
import hashlib
from datetime import datetime, timedelta
from app.extensions import db

class PasswordResetToken(db.Model):
    __tablename__ = "password_reset_tokens"

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(db.String(36), db.ForeignKey("users.id"), nullable=False, index=True)
    token_hash = db.Column(db.String(64), nullable=False, unique=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    used_at = db.Column(db.DateTime, nullable=True)

    @classmethod
    def issue(cls, user_id):
        # Generate a secure random string for the URL
        raw_token = secrets.token_urlsafe(32)
        # Store only the hash in the DB for security
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        
        row = cls(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=datetime.utcnow() + timedelta(hours=1)
        )
        db.session.add(row)
        db.session.commit()
        return raw_token

    @classmethod
    def verify(cls, raw_token):
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        row = cls.query.filter_by(token_hash=token_hash, used_at=None).first()
        if not row or row.expires_at < datetime.utcnow():
            return None
        return row