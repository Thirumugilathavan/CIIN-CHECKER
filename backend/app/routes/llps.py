from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.llpin_validator import validate_llpin
from app.services.lookup_service import (
    LLP_COVERAGE_NOTE,
    export_llps_csv,
    list_llps,
    lookup_llp_by_llpin,
)

llps_bp = Blueprint("llps", __name__, url_prefix="/api/v1")


@llps_bp.get("/llps")
def get_llps():
    """Return paginated LLP records with search and filters."""
    page = request.args.get("page", default=1, type=int) or 1
    per_page = request.args.get("per_page", default=20, type=int) or 20
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    state = (request.args.get("state") or "").strip()
    district = (request.args.get("district") or "").strip()

    try:
        data = list_llps(
            page=page,
            per_page=per_page,
            q=q,
            status=status,
            state=state,
            district=district,
        )
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while listing LLPs")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to query PostgreSQL LLP dataset.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **data}), 200


@llps_bp.get("/llps/export")
def download_llps_csv():
    """Export filtered LLP records from PostgreSQL as CSV."""
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    state = (request.args.get("state") or "").strip()
    district = (request.args.get("district") or "").strip()

    try:
        csv_text = export_llps_csv(q=q, status=status, state=state, district=district)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while exporting LLPs")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to export LLPs from PostgreSQL.",
            503,
        )
        return jsonify(payload), code

    return Response(
        "\ufeff" + csv_text,
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=llps-export.csv"},
    )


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

    shaped = build_validation_item_response(
        validation_result,
        record,
        lookup_meta={
            "lookup_source": "LOCAL_DATABASE",
            "is_live_api": False,
            "is_fallback": False,
            "coverage_note": LLP_COVERAGE_NOTE,
        },
    )
    if record is None:
        shaped["success"] = False
        return jsonify(shaped), 404

    shaped["success"] = True
    return jsonify(shaped), 200
