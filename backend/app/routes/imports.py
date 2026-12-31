import json

from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response
from app.services.company_import_service import import_companies_from_api, import_companies_from_rows
from app.services.data_gov_client import DataGovApiError
from app.services.file_parser import (
    DEFAULT_MAX_UPLOAD_ROWS,
    FileParseError,
    parse_uploaded_dataset,
    preview_uploaded_dataset,
)
from app.services.llp_import_service import import_llps_from_rows
from app.services.lookup_service import (
    export_import_rejected_csv,
    get_dataset_import,
    list_data_sources,
    list_dataset_imports,
)
from app.utils.auth import require_admin_access

imports_bp = Blueprint("imports", __name__, url_prefix="/api/v1")


def _parse_column_mapping_form_field() -> dict[str, str] | None:
    raw = (request.form.get("column_mapping") or "").strip()
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
    except ValueError as exc:
        raise FileParseError("column_mapping must be valid JSON.") from exc
    if not isinstance(parsed, dict):
        raise FileParseError("column_mapping must be a JSON object.")
    return {str(k): str(v) for k, v in parsed.items() if v}


@imports_bp.get("/imports")
def get_import_history():
    """Return paginated dataset import history records."""
    page = request.args.get("page", default=1, type=int) or 1
    per_page = request.args.get("per_page", default=20, type=int) or 20
    try:
        data = list_dataset_imports(page=page, per_page=per_page)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while fetching import history")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to load dataset import history.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **data}), 200


@imports_bp.get("/imports/<int:import_id>")
def get_import_detail(import_id: int):
    """Return a single dataset import record including any error summary."""
    try:
        record = get_dataset_import(import_id)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while fetching import detail")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to load dataset import record.",
            503,
        )
        return jsonify(payload), code

    if record is None:
        payload, code = build_error_response(
            "IMPORT_NOT_FOUND",
            f"No dataset import record found with ID {import_id}.",
            404,
        )
        return jsonify(payload), code

    return jsonify({"success": True, "import_record": record}), 200


@imports_bp.get("/imports/<int:import_id>/errors/export")
def download_import_rejected_report(import_id: int):
    """Download rejected/failed records for a dataset import as CSV."""
    try:
        csv_text = export_import_rejected_csv(import_id)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while exporting import error report")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to export rejected-record report.",
            503,
        )
        return jsonify(payload), code

    if csv_text is None:
        payload, code = build_error_response(
            "IMPORT_NOT_FOUND",
            f"No dataset import record found with ID {import_id}.",
            404,
        )
        return jsonify(payload), code

    return Response(
        "\ufeff" + csv_text,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=import-{import_id}-rejected-records.csv"
        },
    )


@imports_bp.get("/sources")
def get_sources():
    """Return configured/imported dataset sources and record counts."""
    try:
        sources = list_data_sources()
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while fetching data sources")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to load dataset sources.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, "sources": sources}), 200


@imports_bp.post("/import/preview")
@require_admin_access
def preview_dataset_file():
    """Inspect uploaded CSV/XLSX headers, sample rows, row count, and auto column mapping."""
    if "file" not in request.files:
        payload, code = build_error_response(
            "MISSING_FILE",
            "Preview request must include a multipart 'file' field (.csv or .xlsx).",
            400,
        )
        return jsonify(payload), code

    dataset_kind = (request.form.get("dataset_kind") or "llp").strip().lower()
    if dataset_kind not in ("llp", "company"):
        dataset_kind = "llp"

    max_bytes = int(current_app.config.get("MAX_UPLOAD_FILE_BYTES", 25 * 1024 * 1024))
    max_rows = int(current_app.config.get("MAX_UPLOAD_ROWS", DEFAULT_MAX_UPLOAD_ROWS))

    try:
        preview = preview_uploaded_dataset(
            request.files["file"],
            max_bytes=max_bytes,
            dataset_kind=dataset_kind,
            max_rows=max_rows,
        )
    except FileParseError as exc:
        payload, code = build_error_response("INVALID_DATASET_FILE", str(exc), 400)
        return jsonify(payload), code

    return jsonify({"success": True, **preview}), 200


@imports_bp.post("/import/company-master")
@require_admin_access
def trigger_company_master_import():
    """Controlled paginated import from data.gov.in Company Master Data API (max 100/request)."""
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        payload, code = build_error_response("INVALID_PAYLOAD", "JSON body must be an object.", 400)
        return jsonify(payload), code

    try:
        limit = int(body.get("limit", 10))
        page_size = int(body.get("page_size", 50))
        offset = int(body.get("offset", 0))
    except (TypeError, ValueError):
        payload, code = build_error_response(
            "INVALID_IMPORT_PARAMETERS",
            "limit, page_size, and offset must be integers.",
            400,
        )
        return jsonify(payload), code

    if limit < 1 or limit > 100:
        payload, code = build_error_response(
            "IMPORT_LIMIT_OUT_OF_RANGE",
            "Individual API import requests are restricted to between 1 and 100 records.",
            400,
        )
        return jsonify(payload), code

    if page_size < 1 or page_size > 100:
        payload, code = build_error_response(
            "INVALID_PAGE_SIZE",
            "page_size must be between 1 and 100.",
            400,
        )
        return jsonify(payload), code

    if offset < 0:
        payload, code = build_error_response(
            "INVALID_OFFSET",
            "offset must be 0 or greater.",
            400,
        )
        return jsonify(payload), code

    try:
        summary = import_companies_from_api(limit=limit, page_size=page_size, offset=offset)
    except DataGovApiError as exc:
        status = exc.status_code if exc.status_code and 400 <= exc.status_code < 600 else 502
        payload, _ = build_error_response("DATA_GOV_API_ERROR", str(exc), status)
        return jsonify(payload), status
    except SQLAlchemyError:
        current_app.logger.exception("Database error during company master import")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Database error occurred during company master import.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **summary}), 200


@imports_bp.post("/import/companies/upload")
@require_admin_access
def upload_companies_dataset():
    """Upload a CSV or XLSX file containing company master records."""
    if "file" not in request.files:
        payload, code = build_error_response(
            "MISSING_FILE",
            "Upload must include a multipart 'file' field (.csv or .xlsx).",
            400,
        )
        return jsonify(payload), code

    max_bytes = int(current_app.config.get("MAX_UPLOAD_FILE_BYTES", 25 * 1024 * 1024))
    max_rows = int(current_app.config.get("MAX_UPLOAD_ROWS", DEFAULT_MAX_UPLOAD_ROWS))
    try:
        column_mapping = _parse_column_mapping_form_field()
        filename, import_type, rows = parse_uploaded_dataset(
            request.files["file"], max_bytes=max_bytes, max_rows=max_rows
        )
        summary = import_companies_from_rows(
            rows,
            filename=filename,
            import_type=import_type,
            column_mapping=column_mapping,
        )
    except FileParseError as exc:
        payload, code = build_error_response("INVALID_DATASET_FILE", str(exc), 400)
        return jsonify(payload), code
    except SQLAlchemyError:
        current_app.logger.exception("Database error during company dataset upload")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Database error occurred while saving uploaded company records.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **summary}), 200


@imports_bp.post("/import/llps/upload")
@require_admin_access
def upload_llps_dataset():
    """Upload a CSV or XLSX file containing official LLP master records (e.g. MCA CDM export)."""
    if "file" not in request.files:
        payload, code = build_error_response(
            "MISSING_FILE",
            "Upload must include a multipart 'file' field (.csv or .xlsx).",
            400,
        )
        return jsonify(payload), code

    max_bytes = int(current_app.config.get("MAX_UPLOAD_FILE_BYTES", 25 * 1024 * 1024))
    max_rows = int(current_app.config.get("MAX_UPLOAD_ROWS", DEFAULT_MAX_UPLOAD_ROWS))
    try:
        column_mapping = _parse_column_mapping_form_field()
        filename, import_type, rows = parse_uploaded_dataset(
            request.files["file"], max_bytes=max_bytes, max_rows=max_rows
        )
        summary = import_llps_from_rows(
            rows,
            filename=filename,
            import_type=import_type,
            column_mapping=column_mapping,
        )
    except FileParseError as exc:
        payload, code = build_error_response("INVALID_DATASET_FILE", str(exc), 400)
        return jsonify(payload), code
    except SQLAlchemyError:
        current_app.logger.exception("Database error during LLP dataset upload")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Database error occurred while saving uploaded LLP records.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, **summary}), 200
