import json

from flask import Blueprint, Response, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response
from app.services.company_import_job_service import (
    ImportConflictError,
    ImportNotFoundError,
    ImportStateError,
    cancel_company_import_job,
    get_company_import_status,
    list_import_batches,
    pause_company_import_job,
    resume_company_import_job,
    retry_failed_company_batches,
    start_company_import_job,
)
from app.services.company_import_service import import_companies_from_api, import_companies_from_rows
from app.services.data_gov_client import DataGovApiError, test_data_gov_connection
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


@imports_bp.get("/imports/<int:import_id>/batches")
def get_import_batches(import_id: int):
    """Return paginated batch-level execution statistics for an import run."""
    page = request.args.get("page", default=1, type=int) or 1
    per_page = request.args.get("per_page", default=25, type=int) or 25
    try:
        result = list_import_batches(import_id, page=page, per_page=per_page)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while fetching import batches")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to load batch statistics.",
            503,
        )
        return jsonify(payload), code
    if result is None:
        payload, code = build_error_response(
            "IMPORT_NOT_FOUND",
            f"No dataset import record found with ID {import_id}.",
            404,
        )
        return jsonify(payload), code
    return jsonify({"success": True, **result}), 200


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


@imports_bp.get("/import/company-master/test")
@require_admin_access
def verify_company_master_api_connection():
    """Verify configured data.gov.in API key and return total/updated metadata without leaking secrets."""
    try:
        info = test_data_gov_connection()
    except DataGovApiError as exc:
        status = exc.status_code if exc.status_code and 400 <= exc.status_code < 600 else 502
        payload, _ = build_error_response("DATA_GOV_API_ERROR", str(exc), status)
        return jsonify(payload), status
    return jsonify({"success": True, **info}), 200


@imports_bp.get("/import/company-master/status")
def company_master_import_status():
    """Return latest background company master import job state, progress, and recent batches."""
    import_id = request.args.get("import_id", default=None, type=int)
    try:
        status_payload = get_company_import_status(import_id=import_id)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed while fetching company import status")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to load company master import status.",
            503,
        )
        return jsonify(payload), code
    return jsonify({"success": True, **status_payload}), 200


@imports_bp.post("/import/company-master/start")
@require_admin_access
def start_company_master_background_import():
    """Launch a durable resumable paginated background import from data.gov.in."""
    if not current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        payload, code = build_error_response(
            "BULK_CIN_IMPORT_DISABLED",
            "Bulk CIN downloading is disabled. CIN lookups query the official data.gov.in API live on demand.",
            403,
        )
        return jsonify(payload), code

    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        payload, code = build_error_response("INVALID_PAYLOAD", "JSON body must be an object.", 400)
        return jsonify(payload), code

    max_batch = int(current_app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    try:
        raw_batch = body.get("batch_size")
        batch_size = int(raw_batch) if raw_batch not in (None, "") else None
        raw_limit = body.get("limit")
        target_limit = int(raw_limit) if raw_limit not in (None, "") else None
        offset = int(body.get("offset", 0) or 0)
        resume_from_last = bool(body.get("resume_from_last", False))
    except (TypeError, ValueError):
        payload, code = build_error_response(
            "INVALID_IMPORT_PARAMETERS",
            "batch_size, limit, and offset must be valid integers.",
            400,
        )
        return jsonify(payload), code

    if batch_size is not None and (batch_size < 1 or batch_size > max_batch):
        payload, code = build_error_response(
            "INVALID_BATCH_SIZE",
            f"batch_size must be between 1 and {max_batch} based on data.gov.in latency limits.",
            400,
        )
        return jsonify(payload), code
    if target_limit is not None and target_limit < 1:
        payload, code = build_error_response(
            "IMPORT_LIMIT_OUT_OF_RANGE",
            "limit must be at least 1 when specified (omit for full dataset).",
            400,
        )
        return jsonify(payload), code
    if offset < 0:
        payload, code = build_error_response("INVALID_OFFSET", "offset must be 0 or greater.", 400)
        return jsonify(payload), code

    try:
        app_obj = current_app._get_current_object()
        job = start_company_import_job(
            app_obj,
            batch_size=batch_size,
            target_limit=target_limit,
            offset=offset,
            resume_from_last=resume_from_last,
        )
    except ImportConflictError as exc:
        payload, code = build_error_response("IMPORT_ALREADY_RUNNING", str(exc), 409)
        if exc.active_job:
            payload["job"] = exc.active_job
        return jsonify(payload), code
    except SQLAlchemyError:
        current_app.logger.exception("Database error starting background company import")
        payload, code = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Database error occurred while starting company master import.",
            503,
        )
        return jsonify(payload), code

    return jsonify({"success": True, "job": job}), 202


@imports_bp.post("/import/company-master/pause")
@require_admin_access
def pause_company_master_background_import():
    """Pause the active company master background import after the current batch commits."""
    body = request.get_json(silent=True) or {}
    import_id = body.get("import_id") if isinstance(body, dict) else None
    try:
        job = pause_company_import_job(import_id=int(import_id) if import_id else None)
    except ImportNotFoundError as exc:
        payload, code = build_error_response("IMPORT_NOT_FOUND", str(exc), 404)
        return jsonify(payload), code
    except ImportStateError as exc:
        payload, code = build_error_response("INVALID_JOB_STATE", str(exc), 400)
        return jsonify(payload), code
    except SQLAlchemyError:
        payload, code = build_error_response("DATABASE_UNAVAILABLE", "Unable to pause import job.", 503)
        return jsonify(payload), code
    return jsonify({"success": True, "job": job}), 200


@imports_bp.post("/import/company-master/resume")
@require_admin_access
def resume_company_master_background_import():
    """Resume a paused, interrupted, cancelled, or partially completed company import from saved offset."""
    if not current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        payload, code = build_error_response(
            "BULK_CIN_IMPORT_DISABLED",
            "Bulk CIN downloading is disabled. Historical import jobs cannot be resumed in live API mode.",
            403,
        )
        return jsonify(payload), code

    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        body = {}
    max_batch = int(current_app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    try:
        import_id = int(body["import_id"]) if body.get("import_id") not in (None, "") else None
        batch_size = int(body["batch_size"]) if body.get("batch_size") not in (None, "") else None
        target_limit = int(body["limit"]) if body.get("limit") not in (None, "") else None
    except (TypeError, ValueError):
        payload, code = build_error_response("INVALID_IMPORT_PARAMETERS", "Parameters must be integers.", 400)
        return jsonify(payload), code

    if batch_size is not None and (batch_size < 1 or batch_size > max_batch):
        payload, code = build_error_response(
            "INVALID_BATCH_SIZE",
            f"batch_size must be between 1 and {max_batch}.",
            400,
        )
        return jsonify(payload), code

    try:
        app_obj = current_app._get_current_object()
        job = resume_company_import_job(
            app_obj,
            import_id=import_id,
            batch_size=batch_size,
            target_limit=target_limit,
        )
    except ImportConflictError as exc:
        payload, code = build_error_response("IMPORT_ALREADY_RUNNING", str(exc), 409)
        if exc.active_job:
            payload["job"] = exc.active_job
        return jsonify(payload), code
    except ImportNotFoundError as exc:
        payload, code = build_error_response("IMPORT_NOT_FOUND", str(exc), 404)
        return jsonify(payload), code
    except ImportStateError as exc:
        payload, code = build_error_response("INVALID_JOB_STATE", str(exc), 400)
        return jsonify(payload), code
    except SQLAlchemyError:
        payload, code = build_error_response("DATABASE_UNAVAILABLE", "Unable to resume import job.", 503)
        return jsonify(payload), code

    return jsonify({"success": True, "job": job}), 202


@imports_bp.post("/import/company-master/cancel")
@require_admin_access
def cancel_company_master_background_import():
    """Safely cancel a running or paused company import without losing committed batches."""
    body = request.get_json(silent=True) or {}
    import_id = body.get("import_id") if isinstance(body, dict) else None
    try:
        job = cancel_company_import_job(import_id=int(import_id) if import_id else None)
    except ImportNotFoundError as exc:
        payload, code = build_error_response("IMPORT_NOT_FOUND", str(exc), 404)
        return jsonify(payload), code
    except SQLAlchemyError:
        payload, code = build_error_response("DATABASE_UNAVAILABLE", "Unable to cancel import job.", 503)
        return jsonify(payload), code
    return jsonify({"success": True, "job": job}), 200


@imports_bp.post("/import/company-master/retry-failed")
@require_admin_access
def retry_company_master_failed_batches():
    """Retry any failed offset batches recorded on a background company import job."""
    if not current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        payload, code = build_error_response(
            "BULK_CIN_IMPORT_DISABLED",
            "Bulk CIN downloading is disabled. Failed batch retries are disabled in live API mode.",
            403,
        )
        return jsonify(payload), code

    body = request.get_json(silent=True) or {}
    import_id = body.get("import_id") if isinstance(body, dict) else None
    try:
        app_obj = current_app._get_current_object()
        job = retry_failed_company_batches(
            app_obj,
            import_id=int(import_id) if import_id else None,
        )
    except ImportConflictError as exc:
        payload, code = build_error_response("IMPORT_ALREADY_RUNNING", str(exc), 409)
        if exc.active_job:
            payload["job"] = exc.active_job
        return jsonify(payload), code
    except ImportNotFoundError as exc:
        payload, code = build_error_response("IMPORT_NOT_FOUND", str(exc), 404)
        return jsonify(payload), code
    except ImportStateError as exc:
        payload, code = build_error_response("INVALID_JOB_STATE", str(exc), 400)
        return jsonify(payload), code
    except SQLAlchemyError:
        payload, code = build_error_response("DATABASE_UNAVAILABLE", "Unable to retry failed batches.", 503)
        return jsonify(payload), code
    return jsonify({"success": True, "job": job}), 202


@imports_bp.post("/import/company-master")
@require_admin_access
def trigger_company_master_import():
    """Controlled synchronous paginated import from data.gov.in Company Master Data API (max 100/request)."""
    if not current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False):
        payload, code = build_error_response(
            "BULK_CIN_IMPORT_DISABLED",
            "Bulk CIN downloading is disabled. Individual CIN searches retrieve records live from data.gov.in.",
            403,
        )
        return jsonify(payload), code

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
