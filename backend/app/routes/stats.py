from flask import Blueprint, current_app, jsonify
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response
from app.services.lookup_service import get_dataset_statistics

stats_bp = Blueprint("stats", __name__, url_prefix="/api/v1")


@stats_bp.get("/stats")
def get_stats():
    """Return local PostgreSQL dataset counts, sources, and latest import metadata."""
    try:
        stats = get_dataset_statistics()
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed during statistics lookup")
        payload, status = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to query PostgreSQL statistics at this time.",
            503,
        )
        return jsonify(payload), status

    return jsonify({"success": True, **stats}), 200
