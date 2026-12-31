from flask import Blueprint, current_app, jsonify

from app.services.lookup_service import check_database_health
from app.utils.auth import get_admin_auth_status

health_bp = Blueprint("health", __name__, url_prefix="/api/v1")


@health_bp.get("/health")
def health_check():
    """Report Flask API, PostgreSQL connection health, and non-sensitive readiness flags."""
    db_ok, db_meta = check_database_health()
    api_readiness = {
        "data_gov_configured": bool((current_app.config.get("DATA_GOV_API_KEY") or "").strip()),
        **get_admin_auth_status(),
    }

    if not db_ok:
        return (
            jsonify(
                {
                    "status": "error",
                    "backend": "running",
                    "database": "disconnected",
                    "database_name": None,
                    "api_readiness": api_readiness,
                    "message": "PostgreSQL database connection is unavailable.",
                }
            ),
            503,
        )

    return (
        jsonify(
            {
                "status": "success",
                "backend": "running",
                "database": "connected",
                "database_name": db_meta.get("database_name"),
                "api_readiness": api_readiness,
            }
        ),
        200,
    )
