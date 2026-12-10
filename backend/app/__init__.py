# backend/app/__init__.py
import os
from pathlib import Path  
from flasgger import Swagger                         # CHANGED: for swagger.yaml path

from flask import Flask, jsonify, send_from_directory

from app.config import config_map
from app.errors import register_error_handlers
# CHANGED: added `limiter` — initialized below for rate limiting on
# /auth and /mpesa routes.
from app.extensions import bcrypt, cors, db, jwt, mail, ma, migrate, limiter
from app.logging_config import setup_logging
from app.extensions import socketio


def create_app(config_name: str | None = None) -> Flask:
    config_name = config_name or os.getenv("ENVIRONMENT", "development")

    app = Flask(__name__)
    app.config.from_object(config_map[config_name])

    setup_logging(app)

    # --- Extensions ---
    db.init_app(app)
    migrate.init_app(app, db)
    ma.init_app(app)
    jwt.init_app(app)
    bcrypt.init_app(app)
    mail.init_app(app)
    socketio.init_app(app, cors_allowed_origins="*")

    # CHANGED: bind the limiter. Must happen before the blueprints are
    # registered below, because @limiter.limit(...) decorators on those
    # routes need an initialized limiter to work.
    limiter.init_app(app)

    # --- Swagger ---
    # UNCHANGED (kept verbatim). Note: instantiating Swagger here works,
    # but the module-level `swagger = Swagger()` in extensions.py is unused.
    # Not a bug, just dead code — you can remove that line separately.
    swagger_config = {
        "headers": [],
        "specs": [
            {
                "endpoint": 'apispec',
                "route": '/apispec.json',
                "rule_filter": lambda rule: True,
                "model_filter": lambda tag: True,
            }
        ],
        "static_url_path": "/flasgger_static",
        "swagger_ui": True,
        "specs_route": "/apidocs/"
    }
    swagger = Swagger(app, config=swagger_config)
    swagger.template = {
        "securityDefinitions": {
            "Bearer": {
                "type": "apiKey",
                "name": "Authorization",
                "in": "header",
                "description": "JWT Authorization header using the Bearer scheme. Example: 'Bearer {token}'"
            }
        },
        "security": [{"Bearer": []}]
    }

    # --- CORS ---
    # UNCHANGED. The DEBUG->['*'] branch is intentional for dev; ProductionConfig
    # sets DEBUG=False and a specific origin list, so prod stays locked down.
    origins = app.config.get('CORS_ORIGINS', [
        'http://localhost:5173',
        'http://localhost:3000',
        'https://deliveroo-beta.vercel.app',
        'https://vercel.com'
    ])
    if isinstance(origins, str):
        origins = [o.strip() for o in origins.split(',') if o.strip()]
    if app.config.get('DEBUG', False):
        origins = ['*']
    if 'https://deliveroo-beta.vercel.app' not in origins and '*' not in origins:
        origins.append('https://deliveroo-beta.vercel.app')

    cors.init_app(
        app,
        resources={
            r"/*": {
                "origins": origins,
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization", "Accept", "X-Requested-With"],
                "expose_headers": ["Content-Type", "Authorization"],
                "supports_credentials": True,
                "max_age": 86400
            }
        }
    )

    register_error_handlers(app)

    # Ensures every model is registered with db.metadata before Flask-Migrate runs
    from app import models  # noqa: F401

    # --- Blueprints ---
    # UNCHANGED. All 8 blueprints registered.
    from app.routes.auth import auth_bp
    from app.routes.parcel import parcel_bp
    from app.routes.admin import admin_bp
    from app.routes.notification import notification_bp
    from app.routes.rider import rider_bp
    from app.routes.customer import customer_bp
    from app.routes.payment import payment_bp
    from app.routes.mpesa import mpesa_bp

    app.register_blueprint(auth_bp, url_prefix="/auth")
    app.register_blueprint(parcel_bp, url_prefix="/parcels")
    app.register_blueprint(admin_bp, url_prefix="/admin")
    app.register_blueprint(notification_bp, url_prefix="/notifications")
    app.register_blueprint(rider_bp, url_prefix="/rider")
    app.register_blueprint(customer_bp, url_prefix="/customer")
    app.register_blueprint(payment_bp, url_prefix="/payments")
    app.register_blueprint(mpesa_bp, url_prefix="/mpesa")

    from app import socket_events  # noqa: F401

    # CHANGED: new CLI command. Run `flask --app wsgi seed-demo` to create
    # the three demo users + sample parcels (idempotent — safe to re-run).
    # The import is inside the function so `seeds` is only loaded when the
    # command is actually invoked, not at app startup.
    @app.cli.command("seed-demo")
    def seed_demo():
        from seeds.demo_users import seed
        seed()

    # CHANGED: swagger.yaml path was hardcoded to
    # '/home/allan-kimani/Deliveroo/backend', which only exists on one
    # developer's machine. On Render (or any other machine) this route
    # would 500 because the directory doesn't exist. Now it's relative
    # to this file: __init__.py lives in backend/app/, so parent.parent
    # is backend/, where swagger.yaml sits.
    @app.route("/swagger.yaml")
    def swagger_yaml():
        return send_from_directory(
            Path(__file__).resolve().parent.parent,
            "swagger.yaml",
            mimetype="text/yaml",
        )

    @app.route("/")
    def root():
        return jsonify({"message": f"{app.config['APP_NAME']} is running"})

    # CHANGED: /health now actually pings the DB and Redis. Before, it
    # returned "healthy" unconditionally, so UptimeRobot (and any other
    # monitor) would report the service up even if it couldn't reach the
    # database. Now it returns 503 if either dependency is down, which is
    # what "health check" is supposed to mean.
    @app.route("/health")
    def health_check():
        from sqlalchemy import text

        db_ok = False
        redis_ok = False
        try:
            db.session.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            pass

        try:
            from app.services.redis_service import redis_service
            redis_ok = redis_service.is_connected()
        except Exception:
            pass

        status = "healthy" if db_ok and redis_ok else "degraded"
        code = 200 if status == "healthy" else 503
        return jsonify({
            "status": status,
            "environment": config_name,
            "db": db_ok,
            "redis": redis_ok,
        }), code

    app.logger.info(f"{app.config['APP_NAME']} created ({config_name})")

    return app