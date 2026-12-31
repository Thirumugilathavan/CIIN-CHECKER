from flask import Blueprint, current_app, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from app.schemas.response import build_error_response, build_validation_item_response
from app.services.identifier_service import validate_single_identifier
from app.services.lookup_service import LLP_COVERAGE_NOTE, bulk_lookup_records

validation_bp = Blueprint("validation", __name__, url_prefix="/api/v1")


@validation_bp.post("/validate")
def bulk_validate():
    """Validate and look up up to 500 CIN/LLPIN identifiers in one request."""
    if not request.is_json:
        payload, status = build_error_response(
            "UNSUPPORTED_MEDIA_TYPE",
            "Request content type must be application/json.",
            400,
        )
        return jsonify(payload), status

    try:
        body = request.get_json(silent=False)
    except Exception:
        payload, status = build_error_response(
            "MALFORMED_JSON",
            "Request body contains malformed JSON.",
            400,
        )
        return jsonify(payload), status

    if not isinstance(body, dict) or "identifiers" not in body:
        payload, status = build_error_response(
            "INVALID_PAYLOAD",
            "Request JSON must include an 'identifiers' array.",
            400,
        )
        return jsonify(payload), status

    identifiers = body["identifiers"]
    if not isinstance(identifiers, list):
        payload, status = build_error_response(
            "INVALID_IDENTIFIERS_FIELD",
            "The 'identifiers' field must be an array of identifier strings.",
            400,
        )
        return jsonify(payload), status

    max_limit = int(current_app.config.get("MAX_BULK_IDENTIFIERS", 500))
    if len(identifiers) > max_limit:
        payload, status = build_error_response(
            "BATCH_LIMIT_EXCEEDED",
            f"A maximum of {max_limit} identifiers is allowed per request (received {len(identifiers)}).",
            400,
            {"max_limit": max_limit, "received": len(identifiers)},
        )
        return jsonify(payload), status

    if len(identifiers) == 0:
        return (
            jsonify(
                {
                    "success": True,
                    "total": 0,
                    "summary": {
                        "total": 0,
                        "valid_format": 0,
                        "invalid_format": 0,
                        "unknown_identifier": 0,
                        "found_in_database": 0,
                        "not_found_in_database": 0,
                        "cin_count": 0,
                        "llpin_count": 0,
                    },
                    "results": [],
                }
            ),
            200,
        )

    validated_items = [validate_single_identifier(item) for item in identifiers]

    valid_cins = [
        item["normalized_identifier"]
        for item in validated_items
        if item["format_valid"] and item["identifier_type"] == "CIN"
    ]
    valid_llpins = [
        item["normalized_identifier"]
        for item in validated_items
        if item["format_valid"] and item["identifier_type"] == "LLPIN"
    ]

    try:
        companies_map, llps_map = bulk_lookup_records(valid_cins, valid_llpins)
    except SQLAlchemyError:
        current_app.logger.exception("Database query failed during bulk validation")
        payload, status = build_error_response(
            "DATABASE_UNAVAILABLE",
            "Unable to query PostgreSQL database at this time.",
            503,
        )
        return jsonify(payload), status

    results: list[dict] = []
    valid_format_count = 0
    invalid_format_count = 0
    unknown_count = 0
    found_count = 0
    not_found_count = 0
    cin_count = 0
    llpin_count = 0

    for item in validated_items:
        record = None
        lookup_meta = None
        if item["format_valid"]:
            if item["identifier_type"] == "CIN":
                entry = companies_map.get(item["normalized_identifier"])
                if isinstance(entry, dict):
                    if "_not_found_meta" in entry:
                        lookup_meta = entry["_not_found_meta"]
                        record = None
                    elif "_lookup_meta" in entry:
                        lookup_meta = entry["_lookup_meta"]
                        record = {k: v for k, v in entry.items() if k != "_lookup_meta"}
                    else:
                        record = entry
            elif item["identifier_type"] == "LLPIN":
                record = llps_map.get(item["normalized_identifier"])
                lookup_meta = {
                    "lookup_source": "LOCAL_POSTGRES_LLP",
                    "is_live_api": False,
                    "is_fallback": False,
                    "coverage_note": LLP_COVERAGE_NOTE,
                    "message": (
                        "Matching LLP record found in local PostgreSQL MCA LLP dataset."
                        if record is not None
                        else None
                    ),
                }

        shaped = build_validation_item_response(item, record, lookup_meta=lookup_meta)
        results.append(shaped)

        if shaped["identifier_type"] == "CIN":
            cin_count += 1
        elif shaped["identifier_type"] == "LLPIN":
            llpin_count += 1
        else:
            unknown_count += 1

        if shaped["format_valid"]:
            valid_format_count += 1
            if shaped["database_status"] == "FOUND":
                found_count += 1
            else:
                not_found_count += 1
        else:
            invalid_format_count += 1

    return (
        jsonify(
            {
                "success": True,
                "total": len(results),
                "summary": {
                    "total": len(results),
                    "valid_format": valid_format_count,
                    "invalid_format": invalid_format_count,
                    "unknown_identifier": unknown_count,
                    "found_in_database": found_count,
                    "not_found_in_database": not_found_count,
                    "cin_count": cin_count,
                    "llpin_count": llpin_count,
                },
                "results": results,
            }
        ),
        200,
    )
