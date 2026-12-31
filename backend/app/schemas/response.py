"""Structured response helpers for REST API endpoints."""

from app.services.lookup_service import NOT_CHECKED_MESSAGE, NOT_FOUND_MESSAGE


def build_validation_item_response(
    validation_result: dict,
    record: dict | None,
    lookup_meta: dict | None = None,
) -> dict:
    """Combine structural validation output with live API / PostgreSQL lookup record."""
    format_valid = validation_result["format_valid"]
    meta = dict(lookup_meta) if isinstance(lookup_meta, dict) else {}

    if not format_valid:
        database_status = "NOT_CHECKED"
        first_error = (
            validation_result["errors"][0]["reason"]
            if validation_result["errors"]
            else "Identifier failed format validation."
        )
        message = first_error
        lookup_source = "NONE"
    elif record is not None:
        database_status = "FOUND"
        lookup_source = meta.get("lookup_source") or "LOCAL_DATABASE"
        message = meta.get("message") or "Matching record found in the local dataset."
    else:
        lookup_source = meta.get("lookup_source") or "LOCAL_DATABASE"
        if lookup_source == "API_ERROR":
            database_status = "API_ERROR"
        elif lookup_source == "SKIPPED_BULK_LIMIT":
            database_status = "NOT_CHECKED"
        else:
            database_status = "NOT_FOUND"
        message = meta.get("message") or NOT_FOUND_MESSAGE

    return {
        "original_input": validation_result["original_input"],
        "normalized_identifier": validation_result["normalized_identifier"],
        "identifier_type": validation_result["identifier_type"],
        "format_valid": format_valid,
        "validation_status": validation_result["validation_status"],
        "database_status": database_status,
        "lookup_source": lookup_source,
        "error_type": meta.get("error_type"),
        "is_live_api": bool(meta.get("is_live_api", False)),
        "is_fallback": bool(meta.get("is_fallback", False)),
        "api_error": meta.get("api_error"),
        "api_updated_date": meta.get("api_updated_date"),
        "coverage_note": meta.get("coverage_note"),
        "message": message,
        "errors": validation_result["errors"],
        "warnings": validation_result["warnings"],
        "notes": validation_result["notes"],
        "decoded": validation_result["decoded"],
        "record": record,
    }


def build_error_response(error: str, message: str, status_code: int, details: dict | None = None) -> tuple[dict, int]:
    """Return consistent JSON error envelope."""
    payload = {
        "success": False,
        "error": error,
        "message": message,
    }
    if details:
        payload["details"] = details
    return payload, status_code


__all__ = [
    "build_validation_item_response",
    "build_error_response",
    "NOT_CHECKED_MESSAGE",
    "NOT_FOUND_MESSAGE",
]
