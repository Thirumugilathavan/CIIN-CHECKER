from flask import Blueprint, jsonify

from app.services.lookup_service import check_database_health

health_bp = Blueprint("health", __name__, url_prefix="/api/v1")


@health_bp.get("/health")
def health_check():
    """Report Flask API and PostgreSQL connection health."""
    db_ok, _ = check_database_health()
    if not db_ok:
        return (
            jsonify(
                {
                    "status": "error",
                    "backend": "running",
                    "database": "disconnected",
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
            }
        ),
        200,
    )
