from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.cin_validator import validate_cin
from app.services.lookup_service import (
    export_companies_csv,
    list_companies,
    lookup_company_live_or_fallback,
)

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
    """Validate a CIN locally, query live data.gov.in API, and fall back to local PostgreSQL only on API outage."""
    validation_result = validate_cin(cin)
    if not validation_result["format_valid"]:
        shaped = build_validation_item_response(validation_result, None)
        shaped["success"] = False
        return jsonify(shaped), 400

    lookup_res = lookup_company_live_or_fallback(validation_result["normalized_identifier"])
    record = lookup_res["record"]
    shaped = build_validation_item_response(
        validation_result,
        record,
        lookup_meta={
            "lookup_source": lookup_res["lookup_source"],
            "error_type": lookup_res.get("error_type"),
            "is_live_api": lookup_res["is_live_api"],
            "is_fallback": lookup_res["is_fallback"],
            "api_error": lookup_res.get("api_error"),
            "api_updated_date": lookup_res.get("api_updated_date"),
            "coverage_note": lookup_res.get("coverage_note"),
            "message": lookup_res["message"],
        },
    )
    status_code = int(lookup_res.get("status_code", 200 if record else 404))
    shaped["success"] = status_code == 200 and record is not None
    if status_code >= 500 or status_code == 429:
        shaped["error"] = lookup_res.get("error_type") or "DATA_GOV_API_UNAVAILABLE"
    return jsonify(shaped), status_code
