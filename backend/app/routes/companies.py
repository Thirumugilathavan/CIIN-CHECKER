from flask import Blueprint, current_app, jsonify
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.cin_validator import validate_cin
from app.services.lookup_service import lookup_company_by_cin

companies_bp = Blueprint("companies", __name__, url_prefix="/api/v1")


@companies_bp.get("/companies/<path:cin>")
def get_company(cin: str):
    """Validate a CIN and look up any corresponding company record in PostgreSQL."""
    validation_result = validate_cin(cin)
    if not validation_result["format_valid"]:
        shaped = build_validation_item_response(validation_result, None)
        shaped["success"] = False
        return jsonify(shaped), 400

    try:
        record = lookup_company_by_cin(validation_result["normalized_identifier"])
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed during company lookup")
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
