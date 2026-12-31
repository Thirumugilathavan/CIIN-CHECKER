import logging
import os

from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from config import CONFIG_BY_NAME, normalize_database_url
from app.extensions import cors, db, migrate
from app.cli import register_cli_commands
from app.routes import companies_bp, health_bp, imports_bp, llps_bp, stats_bp, validation_bp
from app.schemas.response import build_error_response


def create_app(config_name: str | None = None, config_overrides: dict | None = None) -> Flask:
    """Flask application factory for the CIN & LLPIN Checker API."""
    env_name = config_name or os.getenv("FLASK_ENV", "development")
    config_cls = CONFIG_BY_NAME.get(env_name, CONFIG_BY_NAME["development"])

    app = Flask(__name__)
    app.config.from_object(config_cls)
    if config_overrides:
        app.config.update(config_overrides)

    app.config["SQLALCHEMY_DATABASE_URI"] = normalize_database_url(
        app.config.get("SQLALCHEMY_DATABASE_URI")
    )

    _configure_logging(app)

    # Initialize extensions
    db.init_app(app)
    migrate.init_app(app, db)
    cors.init_app(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-Admin-Token"],
    )

    # Register blueprints
    app.register_blueprint(health_bp)
    app.register_blueprint(validation_bp)
    app.register_blueprint(companies_bp)
    app.register_blueprint(llps_bp)
    app.register_blueprint(stats_bp)
    app.register_blueprint(imports_bp)

    _register_error_handlers(app)
    register_cli_commands(app)

    @app.after_request
    def _add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        return response

    return app


def _configure_logging(app: Flask) -> None:
    level_name = app.config.get("LOG_LEVEL", "INFO")
    level = getattr(logging, level_name, logging.INFO)
    app.logger.setLevel(level)
    if not app.logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(
            logging.Formatter("[%(asctime)s] %(levelname)s in %(module)s: %(message)s")
        )
        app.logger.addHandler(handler)


def _register_error_handlers(app: Flask) -> None:
    @app.errorhandler(RequestEntityTooLarge)
    def handle_payload_too_large(_err):
        max_bytes = int(app.config.get("MAX_CONTENT_LENGTH") or 0)
        max_mb = round(max_bytes / (1024 * 1024), 1) if max_bytes else 25
        payload, status = build_error_response(
            "PAYLOAD_TOO_LARGE",
            f"Request payload exceeds the maximum allowed size ({max_mb} MB).",
            413,
        )
        return jsonify(payload), status

    @app.errorhandler(404)
    def handle_not_found(_err):
        payload, status = build_error_response(
            "NOT_FOUND",
            "The requested API resource was not found.",
            404,
        )
        return jsonify(payload), status

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        payload, status = build_error_response(
            "METHOD_NOT_ALLOWED",
            "The HTTP method is not allowed for this endpoint.",
            405,
        )
        return jsonify(payload), status

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        payload, status = build_error_response(
            "HTTP_ERROR",
            err.description or "An HTTP error occurred.",
            err.code or 400,
        )
        return jsonify(payload), status

    @app.errorhandler(Exception)
    def handle_unexpected_error(err: Exception):
        app.logger.exception("Unhandled internal error: %s", type(err).__name__)
        payload, status = build_error_response(
            "INTERNAL_SERVER_ERROR",
            "An unexpected server error occurred.",
            500,
        )
        return jsonify(payload), status
