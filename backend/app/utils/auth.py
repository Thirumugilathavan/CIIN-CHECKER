"""Administrative endpoint access guard for dataset imports.

Security policy:
- If ADMIN_IMPORT_TOKEN is configured, requests must supply a matching X-Admin-Token
  header (or Authorization: Bearer <token>) verified in constant time.
- If ADMIN_IMPORT_TOKEN is empty:
  - In production mode, administrative import endpoints are blocked (403).
  - In development/testing mode, access is restricted to loopback addresses
    (127.0.0.1, ::1, or Flask test client) so remote hosts cannot invoke imports.
"""

from functools import wraps
import hmac

from flask import current_app, jsonify, request

from app.schemas.response import build_error_response

LOOPBACK_ADDRS = {"127.0.0.1", "::1", "::ffff:127.0.0.1"}


def get_admin_auth_status() -> dict:
    token = (current_app.config.get("ADMIN_IMPORT_TOKEN") or "").strip()
    if token:
        return {"admin_token_required": True, "auth_mode": "token"}
    if current_app.debug or current_app.testing:
        return {"admin_token_required": False, "auth_mode": "development_loopback_only"}
    return {"admin_token_required": True, "auth_mode": "disabled_in_production"}


def require_admin_access(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        configured_token = (current_app.config.get("ADMIN_IMPORT_TOKEN") or "").strip()
        if configured_token:
            provided = (request.headers.get("X-Admin-Token") or "").strip()
            if not provided:
                auth_header = (request.headers.get("Authorization") or "").strip()
                if auth_header.lower().startswith("bearer "):
                    provided = auth_header[7:].strip()

            if not provided or not hmac.compare_digest(provided, configured_token):
                payload, status = build_error_response(
                    "UNAUTHORIZED_ADMIN_ACTION",
                    "Valid administrative token (X-Admin-Token) is required for import operations.",
                    401,
                )
                return jsonify(payload), status
            return fn(*args, **kwargs)

        if not current_app.debug and not current_app.testing:
            payload, status = build_error_response(
                "ADMIN_TOKEN_NOT_CONFIGURED",
                "Administrative imports are disabled in production until ADMIN_IMPORT_TOKEN is configured.",
                403,
            )
            return jsonify(payload), status

        remote = request.remote_addr
        if remote is not None and remote not in LOOPBACK_ADDRS:
            payload, status = build_error_response(
                "FORBIDDEN_REMOTE_ADMIN",
                "Development-mode unauthenticated imports are restricted to localhost loopback requests.",
                403,
            )
            return jsonify(payload), status

        return fn(*args, **kwargs)

    return wrapper
