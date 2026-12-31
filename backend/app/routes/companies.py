from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.cin_validator import validate_cin
from app.services.lookup_service import export_companies_csv, list_companies, lookup_company_by_cin

companies_bp = Blueprint("companies", __name__, url_prefix="/api/v1")


@companies_bp.get("/companies")
def get_companies():
    """Return paginated companies with search and attribute filters."""
    page = request.args.get("page", default=1, type=int) or 1
    per_page = request.args.get("per_page", default=20, type=int) or 20
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    state = (request.args.get("state") or "").strip()
    category = (request.args.get("category") or "").strip()
    company_class = (request.args.get("company_class") or "").strip()

    try:
        data = list_companies(
            page=page,
            per_page=per_page,
            q=q,
            status=status,
            state=state,
            category=category,
            company_class=company_class,
        )
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while listing companies")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to query PostgreSQL companies dataset.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **data}), 200


@companies_bp.get("/companies/export")
def download_companies_csv():
    """Export filtered company records from PostgreSQL as CSV."""
    q = (request.args.get("q") or "").strip()
    status = (request.args.get("status") or "").strip()
    state = (request.args.get("state") or "").strip()
    category = (request.args.get("category") or "").strip()
    company_class = (request.args.get("company_class") or "").strip()

    try:
        csv_text = export_companies_csv(
            q=q, status=status, state=state, category=category, company_class=company_class
        )
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while exporting companies")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to export companies from PostgreSQL.",
            503,
        )
        return jsonify(payload), code

    return Response(
        "\ufeff" + csv_text,
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=companies-export.csv"},
    )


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
