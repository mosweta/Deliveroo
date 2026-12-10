# backend/app/routes/auth.py
from datetime import timedelta
import logging

from flask import Blueprint, request, jsonify
from flask_jwt_extended import (
    jwt_required, get_jwt_identity, get_jwt, create_access_token,
)
from flasgger import swag_from

from app.schemas.user_schema import user_schema
from app.services.auth_service import (
    register_user, login_user, get_user_by_id,
    validate_password_strength, generate_tokens_for_user,
    generate_activation_token, activate_user_by_token,
    generate_mfa_otp, verify_mfa_otp,
)
from app.services.password_reset_service import (
    request_password_reset,
    reset_password as do_reset_password,   # CHANGED: renamed to avoid shadowing
)
from app.extensions import db
from app.models.token_blocklist import TokenBlocklist
from app.models.user import User

logger = logging.getLogger(__name__)

auth_bp = Blueprint("auth", __name__)


# ============================================================================
# REGISTER
# ============================================================================
@auth_bp.route("/register", methods=["POST"])
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Register a new user',
    'description': 'Create a new user account. Sends activation email; does NOT log them in.',
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'first_name': {'type': 'string', 'example': 'John'},
                'last_name': {'type': 'string', 'example': 'Mwangi'},
                'email': {'type': 'string', 'example': 'john@example.com'},
                'phone_number': {'type': 'string', 'example': '+254 712 345 678'},
                'password': {'type': 'string', 'example': 'Password123!'},
                'confirm_password': {'type': 'string', 'example': 'Password123!'},
                'role': {'type': 'string', 'enum': ['customer', 'driver'], 'default': 'customer'},
                # Driver fields (required if role='driver'):
                'vehicle_type': {'type': 'string', 'example': 'motorcycle'},
                'vehicle_model': {'type': 'string', 'example': 'Honda CB125'},
                'plate': {'type': 'string', 'example': 'KMD 123X'},
                'license_number': {'type': 'string', 'example': 'DL123456'},
                'license_expiry': {'type': 'string', 'format': 'date', 'example': '2027-12-31'},
                'insurance_expiry': {'type': 'string', 'format': 'date', 'example': '2027-12-31'}
            },
            'required': ['first_name', 'last_name', 'email', 'phone_number',
                         'password', 'confirm_password']
        }
    }],
    'responses': {
        201: {'description': 'Account created. Activation email sent.'},
        400: {'description': 'Validation error'},
        409: {'description': 'Email or plate already exists'}
    }
})
def register():
    data = request.get_json() or {}
    
    if not data:
        return jsonify({"error": "Request body is required"}), 400
    
    if data.get('password') != data.get('confirm_password'):
        return jsonify({"error": "Passwords do not match"}), 400
    
    user = register_user(data)
    generate_activation_token(user)
    
    return jsonify({
        'success': True,
        'message': 'Account created. Please check your email to activate it.',
    }), 201


# ============================================================================
# ACTIVATE
# ============================================================================
@auth_bp.route("/activate", methods=["POST"])
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Activate account',
    'description': 'Activate a new account using the token sent via email',
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'token': {'type': 'string'}
            },
            'required': ['token']
        }
    }],
    'responses': {
        200: {'description': 'Account activated'},
        400: {'description': 'Invalid or expired token'}
    }
})
def activate_account():
    data = request.get_json() or {}
    raw_token = data.get("token")
    if not raw_token:
        return jsonify({"error": "Activation token is required"}), 400
    
    user = activate_user_by_token(raw_token)
    
    return jsonify({
        "success": True,
        "message": "Account activated. You can now log in.",
    }), 200


# ============================================================================
# LOGIN
# ============================================================================
@auth_bp.route("/login", methods=["POST"])
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Login user',
    'description': 'Authenticate with email and password. May return mfa_required.',
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'email': {'type': 'string', 'example': 'john@example.com'},
                'password': {'type': 'string', 'example': 'Password123!'}
            },
            'required': ['email', 'password']
        }
    }],
    'responses': {
        200: {'description': 'Login successful or MFA required'},
        401: {'description': 'Invalid credentials'},
        403: {'description': 'Account not activated'}
    }
})
def login():
    data = request.get_json() or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    
    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400
    
    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email or password"}), 401
    
    if not user.is_active:
        return jsonify({
            "error": "Account not activated. Please check your email for the activation link.",
            "code": "ACCOUNT_NOT_ACTIVE",
        }), 403
    
    # MFA required — return a short-lived token, not the full JWT
    if user.mfa_enabled:
        generate_mfa_otp(user)
        temp_token = create_access_token(
            identity=user.id,
            additional_claims={"mfa_pending": True},
            expires_delta=timedelta(minutes=10),
        )
        return jsonify({
            "success": True,
            "mfa_required": True,
            "mfa_token": temp_token,
            "message": "A one-time login code has been sent to your email.",
        }), 200
    
    # MFA disabled — issue tokens immediately
    access, refresh = generate_tokens_for_user(user)
    return jsonify({
        'success': True,
        'message': 'Login successful',
        'access_token': access,
        'refresh_token': refresh,
        'user': user.to_dict(),
    }), 200


# ============================================================================
# MFA VERIFY
# ============================================================================
@auth_bp.route("/mfa/verify", methods=["POST"])
@jwt_required()
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Verify MFA OTP',
    'description': 'Exchange the temporary mfa_token + 6-digit OTP for real JWTs',
    'security': [{'Bearer': []}],
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'otp': {'type': 'string', 'example': '123456'}
            },
            'required': ['otp']
        }
    }],
    'responses': {
        200: {'description': 'OTP verified. Tokens issued.'},
        400: {'description': 'Invalid token state or missing OTP'},
        401: {'description': 'Invalid or expired OTP'}
    }
})
def mfa_verify():
    claims = get_jwt()
    if not claims.get("mfa_pending"):
        return jsonify({"error": "Invalid token state"}), 400
    
    data = request.get_json() or {}
    otp = str(data.get("otp") or "").strip()
    
    if not otp:
        return jsonify({"error": "OTP is required"}), 400
    
    user_id = get_jwt_identity()
    
    if not verify_mfa_otp(user_id, otp):
        return jsonify({"error": "Invalid or expired OTP"}), 401
    
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    
    access, refresh = generate_tokens_for_user(user)
    
    return jsonify({
        "success": True,
        "access_token": access,
        "refresh_token": refresh,
        "user": user.to_dict(),
    }), 200


# ============================================================================
# ME
# ============================================================================
@auth_bp.route("/me", methods=["GET"])
@jwt_required()
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Get current user profile',
    'description': 'Get the profile of the currently authenticated user',
    'security': [{'Bearer': []}],
    'responses': {
        200: {'description': 'User profile retrieved'},
        401: {'description': 'Unauthorized'}
    }
})
def get_profile():
    user_id = get_jwt_identity()
    user = get_user_by_id(user_id)
    return jsonify({
        'success': True,
        'user': user.to_dict(),
    }), 200


# ============================================================================
# REFRESH
# ============================================================================
@auth_bp.route("/refresh", methods=["POST"])
@jwt_required(refresh=True)
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Refresh access token',
    'description': 'Exchange a valid refresh token for a new access token',
    'security': [{'Bearer': []}],
    'responses': {
        200: {'description': 'New access token issued'},
        401: {'description': 'Refresh token missing, expired, or revoked'}
    }
})
def refresh():
    user_id = get_jwt_identity()
    user = get_user_by_id(user_id)
    
    new_access = create_access_token(
        identity=user.id,
        additional_claims={
            "email": user.email,
            "role": user.role,
            "full_name": user.full_name,
        },
    )
    return jsonify({"success": True, "access_token": new_access}), 200


# ============================================================================
# LOGOUT
# ============================================================================
@auth_bp.route("/logout", methods=["POST"])
@jwt_required(verify_type=False)
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Logout / revoke token',
    'description': 'Revoke the presented access or refresh token',
    'security': [{'Bearer': []}],
    'responses': {
        200: {'description': 'Token revoked'},
        401: {'description': 'No valid token presented'}
    }
})
def logout():
    token = get_jwt()
    db.session.add(TokenBlocklist(jti=token["jti"]))
    db.session.commit()
    return jsonify({"success": True, "message": "Token revoked"}), 200


# ============================================================================
# FORGOT PASSWORD
# ============================================================================
@auth_bp.route("/forgot-password", methods=["POST"])
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Request password reset',
    'description': 'Send a password reset link to the given email (if it exists)',
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'email': {'type': 'string', 'example': 'john@example.com'}
            },
            'required': ['email']
        }
    }],
    'responses': {
        200: {'description': 'Reset link sent (if the email exists)'},
        400: {'description': 'Email is required'}
    }
})
def forgot_password():
    data = request.get_json() or {}
    email = data.get("email", "").strip()

    if not email:
        return jsonify({"error": "Email is required"}), 400

    request_password_reset(email)

    # ALWAYS return 200 to prevent attackers from guessing valid emails
    return jsonify({
        "success": True, 
        "message": "If an account exists with that email, a reset link has been sent."
    }), 200


# ============================================================================
# RESET PASSWORD
# ============================================================================
@auth_bp.route("/reset-password", methods=["POST"])
@swag_from({
    'tags': ['Authentication'],
    'summary': 'Reset password',
    'description': 'Reset password using a valid token from the forgot-password email',
    'parameters': [{
        'name': 'body',
        'in': 'body',
        'required': True,
        'schema': {
            'type': 'object',
            'properties': {
                'token': {'type': 'string'},
                'password': {'type': 'string', 'example': 'NewPassword456!'}
            },
            'required': ['token', 'password']
        }
    }],
    'responses': {
        200: {'description': 'Password updated successfully'},
        400: {'description': 'Invalid token or weak password'}
    }
})
def reset_password():
    data = request.get_json() or {}
    raw_token = data.get("token")
    new_password = data.get("password")

    if not raw_token or not new_password:
        return jsonify({"error": "Token and password are required"}), 400

    if len(new_password) < 8:
        return jsonify({"error": "Password must be at least 8 characters"}), 400

    # CHANGED: call the renamed import to avoid shadowing the route function
    success, message = do_reset_password(raw_token, new_password)

    if not success:
        return jsonify({"error": message}), 400

    return jsonify({
        "success": True,
        "message": message
    }), 200


# ============================================================================
# CORS TEST
# ============================================================================
@auth_bp.route("/cors-test", methods=["GET", "OPTIONS"])
def cors_test():
    return jsonify({
        "success": True,
        "message": "CORS is working!",
        "origin": request.headers.get('Origin', 'No origin header'),
        "method": request.method
    }), 200