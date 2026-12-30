from flask import Blueprint, current_app, jsonify
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.llpin_validator import validate_llpin
from app.services.lookup_service import lookup_llp_by_llpin

llps_bp = Blueprint("llps", __name__, url_prefix="/api/v1")


@llps_bp.get("/llps/<path:llpin>")
def get_llp(llpin: str):
    """Validate an LLPIN and look up any corresponding LLP record in PostgreSQL."""
    validation_result = validate_llpin(llpin)
    if not validation_result["format_valid"]:
        shaped = build_validation_item_response(validation_result, None)
        shaped["success"] = False
        return jsonify(shaped), 400

    try:
        record = lookup_llp_by_llpin(validation_result["normalized_identifier"])
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed during LLP lookup")
        payload, status = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to query PostgreSQL database at this time.",
            503,
        )
        return jsonify(payload), status

    shaped = build_validation_item_response(validation_result, record)
    if record is None:
        shaped["success"] = False
        return jsonify(shaped), 404

    shaped["success"] = True
    return jsonify(shaped), 200
