# backend/app/socket_events.py
from datetime import datetime, timedelta

from flask import request
from flask_socketio import emit, join_room, leave_room
from flask_jwt_extended import decode_token
from sqlalchemy.orm import joinedload

from app.extensions import socketio, db
from app.services.redis_service import redis_service
from app.models.user import User
from app.models.driver import Driver  # CHANGED: for joins
from app.models.parcel import Parcel
from app.models.token_blocklist import TokenBlocklist
import logging
import traceback

logger = logging.getLogger(__name__)

active_connections: dict[str, dict] = {}


def _is_token_revoked(token: str) -> bool:
    """Check the JWT blocklist."""
    try:
        decoded = decode_token(token)
        jti = decoded.get("jti")
        if not jti:
            return True
        return TokenBlocklist.query.filter_by(jti=jti).first() is not None
    except Exception:
        return True


def _get_current_user_id():
    """Resolve the user_id from this socket's sid."""
    conn = active_connections.get(request.sid)
    return conn["user_id"] if conn else None


def _get_rider_locations_from_db():
    """Fallback: rebuild rider locations from User rows if Redis is empty.

    CHANGED: joins Driver and eager-loads driver_profile so we read
    driver.driver_profile.status instead of the removed user.status.
    """
    locations = []
    try:
        cutoff = datetime.utcnow() - timedelta(minutes=5)
        drivers = (
            User.query
            .filter_by(role="driver")
            .options(joinedload(User.driver_profile))
            .filter(
                User.current_latitude.isnot(None),
                User.current_longitude.isnot(None),
                User.last_location_update.isnot(None),
                User.last_location_update >= cutoff,
            )
            .all()
        )
        for user in drivers:
            if not user.driver_profile:
                continue
            loc_status = user.driver_profile.status or "offline"
            location_data = {
                "rider_id": user.id,
                "latitude": user.current_latitude,
                "longitude": user.current_longitude,
                "status": loc_status,
                "last_updated": user.last_location_update.isoformat(),
            }
            locations.append(location_data)
            redis_service.set_rider_location(
                user.id,
                user.current_latitude,
                user.current_longitude,
                loc_status,
            )
        logger.info(f"📍 Retrieved {len(locations)} riders from database")
    except Exception as e:
        logger.error(f"Error getting riders from database: {str(e)}")
    return locations


def _enrich_locations(locations):
    """Attach rider_name, current_parcel, parcel_status, destination."""
    if not locations:
        return locations

    rider_ids = [loc["rider_id"] for loc in locations if loc.get("rider_id")]
    if not rider_ids:
        return locations

    riders_by_id = {
        u.id: u
        for u in User.query.filter(User.id.in_(rider_ids)).all()
    }

    active_parcels = (
        Parcel.query
        .options(joinedload(Parcel.destination))
        .filter(
            Parcel.rider_id.in_(rider_ids),
            Parcel.status.notin_(["Delivered", "Cancelled"]),
        )
        .all()
    )
    parcel_by_rider = {}
    for p in active_parcels:
        parcel_by_rider.setdefault(p.rider_id, p)

    for loc in locations:
        rider = riders_by_id.get(loc["rider_id"])
        if rider:
            loc["rider_name"] = rider.full_name
        parcel = parcel_by_rider.get(loc["rider_id"])
        if parcel:
            loc["current_parcel"] = parcel.tracking_number
            loc["parcel_status"] = parcel.status
            loc["destination"] = parcel.destination.to_dict() if parcel.destination else None

    return locations


# ============================================================
# CONNECT / DISCONNECT
# ============================================================

@socketio.on("connect")
def handle_connect():
    logger.info(f"Client connected: {request.sid}")

    token = request.args.get("token")
    if not token:
        logger.warning(f"Client {request.sid} connected without token")
        return False

    if _is_token_revoked(token):
        logger.warning(f"Client {request.sid} presented a revoked token")
        return False

    try:
        decoded = decode_token(token)
        user_id = decoded.get("sub")
        user_role = decoded.get("role")
        if not user_id:
            return False

        active_connections[request.sid] = {
            "user_id": user_id,
            "role": user_role,
            "connected_at": datetime.utcnow(),
        }

        join_room(f"user_{user_id}")

        if user_role == "driver":
            join_room("rider_room")
            location = redis_service.get_rider_location(user_id)
            if location:
                emit("rider_location_update", location, room="admin_room")

        if user_role == "admin":
            join_room("admin_room")
            all_locations = redis_service.get_all_rider_locations()
            if not all_locations:
                logger.info("📍 Redis empty on admin connect, fetching from database...")
                all_locations = _get_rider_locations_from_db()
            if all_locations:
                _enrich_locations(all_locations)
                emit("all_rider_locations", all_locations, room=request.sid)

        return True

    except Exception as e:
        logger.error(f"Connection error: {str(e)}")
        logger.error(traceback.format_exc())
        return False


@socketio.on("disconnect")
def handle_disconnect():
    logger.info(f"Client disconnected: {request.sid}")

    conn = active_connections.pop(request.sid, None)
    if not conn:
        return

    user_id = conn["user_id"]
    role = conn["role"]

    if role == "driver":
        redis_service.remove_rider_location(user_id)
        emit("rider_offline", {"rider_id": user_id}, room="admin_room")


@socketio.on("ping")
def handle_ping():
    emit("pong")


@socketio.on("authenticate")
def handle_authenticate(data):
    try:
        user_id = (data or {}).get("user_id")
        role = (data or {}).get("role")
        if not user_id:
            return {"error": "User ID required"}

        active_connections[request.sid] = {
            "user_id": user_id,
            "role": role,
            "connected_at": datetime.utcnow(),
        }

        leave_room("admin_room")
        leave_room("rider_room")

        if role == "driver":
            join_room("rider_room")
            location = redis_service.get_rider_location(user_id)
            if location:
                emit("rider_location_update", location, room="admin_room")

        elif role == "admin":
            join_room("admin_room")
            locations = redis_service.get_all_rider_locations()
            if not locations:
                locations = _get_rider_locations_from_db()
            if locations:
                _enrich_locations(locations)
                emit("all_rider_locations", locations, room=request.sid)

        logger.info(f"✅ User {user_id} authenticated as {role} on socket {request.sid}")
        return {"success": True, "role": role}

    except Exception as e:
        logger.error(f"Authentication error: {str(e)}")
        logger.error(traceback.format_exc())
        return {"error": str(e)}


# ============================================================
# RIDER: update location (throttled DB writes)
# ============================================================

@socketio.on("update_location")
def handle_location_update(data):
    """Handle rider location update.

    CHANGED: reads/writes driver status via user.driver_profile.status
    instead of the removed user.status.
    """
    try:
        user_id = _get_current_user_id()
        if not user_id:
            return {"error": "User not found"}

        user = User.query.get(user_id)
        if not user or user.role != "driver":
            return {"error": "Not a rider"}

        driver = user.driver_profile
        if not driver:
            return {"error": "Driver profile not found"}

        latitude = (data or {}).get("latitude")
        longitude = (data or {}).get("longitude")
        status = (data or {}).get("status", "online")
        speed = (data or {}).get("speed", 0)

        if latitude is None or longitude is None:
            return {"error": "Invalid coordinates"}

        # 1. Redis (always)
        location_data = redis_service.set_rider_location(
            user_id, latitude, longitude, status, speed
        )
        if not location_data:
            return {"error": "Failed to store location"}

        # 2. Redis path history
        redis_service.add_rider_path_point(user_id, latitude, longitude)

        # 3. DB throttle: persist every 30s or on status change
        now = datetime.utcnow()
        last_update = user.last_location_update
        status_changed = driver.status != status  # CHANGED
        should_persist = (
            last_update is None
            or (now - last_update).total_seconds() > 30
            or status_changed
        )
        if should_persist:
            user.current_latitude = latitude
            user.current_longitude = longitude
            user.last_location_update = now
            driver.status = status  # CHANGED
            db.session.commit()
            logger.debug(f"💾 Persisted rider {user_id} location to DB")
        else:
            logger.debug(f"⚡ Skipped DB write for rider {user_id} (throttled)")

        # 4. Fetch active parcel
        current_parcel = (
            Parcel.query
            .options(joinedload(Parcel.destination))
            .filter(
                Parcel.rider_id == user_id,
                Parcel.status.notin_(["Delivered", "Cancelled"]),
            )
            .first()
        )

        update_data = {
            "rider_id": user_id,
            "rider_name": user.full_name,
            "latitude": latitude,
            "longitude": longitude,
            "status": status,
            "speed": speed,
            "last_updated": location_data.get("last_updated"),
            "current_parcel": current_parcel.tracking_number if current_parcel else None,
            "parcel_status": current_parcel.status if current_parcel else None,
            "destination": (
                current_parcel.destination.to_dict()
                if current_parcel and current_parcel.destination
                else None
            ),
        }

        # 5. Instant WebSocket push
        emit("rider_location_update", update_data, room="admin_room")
        if current_parcel:
            emit("rider_location_update", update_data, room=f"user_{current_parcel.user_id}")

        return {"success": True}

    except Exception as e:
        logger.error(f"Location update error: {str(e)}")
        logger.error(traceback.format_exc())
        return {"error": str(e)}


# ============================================================
# RIDER: status change
# ============================================================

@socketio.on("rider_status_update")
def handle_rider_status(data):
    """Handle rider status change.

    CHANGED: writes to driver.driver_profile.status with the new
    lowercase values ('available', 'busy', 'on_break', 'offline').
    """
    try:
        user_id = _get_current_user_id()
        if not user_id:
            return {"error": "User not found"}

        new_status = (data or {}).get("status")
        if new_status not in ["available", "busy", "on_break", "offline"]:
            return {"error": "Invalid status"}

        user = User.query.get(user_id)
        if not user or not user.driver_profile:
            return {"error": "Driver profile not found"}

        user.driver_profile.status = new_status  # CHANGED
        db.session.commit()

        if new_status == "offline":
            redis_service.remove_rider_location(user_id)
            emit("rider_offline", {"rider_id": user_id}, room="admin_room")
        else:
            location = redis_service.get_rider_location(user_id)
            if location:
                emit(
                    "rider_location_update",
                    {
                        "rider_id": user_id,
                        "rider_name": user.full_name,
                        "latitude": location.get("latitude"),
                        "longitude": location.get("longitude"),
                        "status": new_status,
                        "last_updated": location.get("last_updated"),
                    },
                    room="admin_room",
                )

        return {"success": True, "status": new_status}

    except Exception as e:
        logger.error(f"Status update error: {str(e)}")
        logger.error(traceback.format_exc())
        return {"error": str(e)}


# ============================================================
# ADMIN: fetch all active riders
# ============================================================

@socketio.on("get_all_riders")
def handle_get_all_riders(data=None):
    """Send all active riders to the requesting admin."""
    try:
        conn = active_connections.get(request.sid)
        if not conn or conn["role"] != "admin":
            return {"error": "Admin access required"}

        locations = redis_service.get_all_rider_locations()
        if not locations:
            logger.info("📍 Redis empty, fetching from database...")
            locations = _get_rider_locations_from_db()

        _enrich_locations(locations)

        logger.info(f"📍 Sending {len(locations)} riders to admin {conn['user_id']}")
        emit("all_rider_locations", locations, room=request.sid)
        return {"success": True, "count": len(locations)}

    except Exception as e:
        logger.error(f"Get all riders error: {str(e)}")
        logger.error(traceback.format_exc())
        return {"error": str(e)}