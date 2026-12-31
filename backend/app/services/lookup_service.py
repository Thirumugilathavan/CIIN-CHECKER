"""Database lookup, search, pagination, export, and statistics service."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import csv
import io
import re

from flask import current_app
from sqlalchemy import func, or_, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models import Company, DataSource, DatasetImport, LLP
from app.services.company_import_service import normalize_live_api_company
from app.services.data_gov_client import DATA_COVERAGE_NOTE, DataGovApiError, fetch_company_by_cin

NOT_FOUND_MESSAGE = "No matching record found in the currently available dataset."
LLP_COVERAGE_NOTE = (
    "Local LLP lookup searches the available Tamil Nadu MCA LLP master dataset (25,259 records); "
    "LLPs registered in other Indian states/ROCs are not included and must be verified on the official MCA V3 portal."
)
API_NOT_FOUND_MESSAGE = (
    "No matching company record was found in the data.gov.in registry snapshot. "
    "Note: An absent record does not mean a company is unregistered on live MCA portals."
)
NOT_CHECKED_MESSAGE = "Lookup skipped because the identifier format is invalid."
FORMULA_TRIGGER_RE = re.compile(r"^[=+\-@\t\r]")


def _friendly_api_error_message(exc: DataGovApiError) -> str:
    code = getattr(exc, "error_code", "API_UNAVAILABLE")
    if exc.status_code == 504 or code == "API_TIMEOUT":
        return "We couldn't retrieve the company information because the official registry service timed out. Please try again shortly."
    if exc.status_code == 429 or code == "RATE_LIMITED":
        return "The official data service is receiving too many requests right now. Please wait a few seconds and try again."
    if code == "UNEXPECTED_API_RESPONSE":
        return "We received an unexpected response from the official verification service. Please try again shortly."
    return "We couldn't retrieve the company information right now. Please try again shortly."


def check_database_health() -> tuple[bool, dict]:
    """Execute a lightweight SQL ping and return non-sensitive database metadata."""
    try:
        row = db.session.execute(text("SELECT current_database();")).fetchone()
        db_name = row[0] if row else None
        return True, {"database_name": db_name}
    except Exception:
        return False, {}


def lookup_company_by_cin(normalized_cin: str) -> dict | None:
    """Look up a single company record by normalized 21-character CIN in local PostgreSQL (fallback only)."""
    record = (
        db.session.query(Company)
        .options(joinedload(Company.source))
        .filter(Company.cin == normalized_cin)
        .first()
    )
    return record.to_dict() if record else None


def lookup_company_live_or_fallback(normalized_cin: str) -> dict:
    """Query live data.gov.in API by CIN (without persisting); fall back to local DB only on API error."""
    try:
        api_res = fetch_company_by_cin(normalized_cin)
    except DataGovApiError as exc:
        local_record = None
        db_fallback_error = None
        try:
            local_record = lookup_company_by_cin(normalized_cin)
        except SQLAlchemyError as db_exc:
            db_fallback_error = type(db_exc).__name__

        friendly_msg = _friendly_api_error_message(exc)
        err_code = getattr(exc, "error_code", "API_UNAVAILABLE")

        if local_record is not None:
            return {
                "record": local_record,
                "lookup_source": "LOCAL_FALLBACK",
                "error_type": err_code,
                "is_live_api": False,
                "is_fallback": True,
                "api_error": str(exc),
                "api_updated_date": None,
                "status_code": 200,
                "coverage_note": DATA_COVERAGE_NOTE,
                "message": (
                    "The live company verification service is temporarily unavailable. "
                    "Showing a previously stored local snapshot record, which may be outdated."
                ),
            }

        http_code = 429 if exc.status_code == 429 else (504 if exc.status_code == 504 else 503)
        if db_fallback_error:
            friendly_msg = "We couldn't retrieve the company information right now. Please try again shortly."
        return {
            "record": None,
            "lookup_source": "API_ERROR",
            "error_type": err_code,
            "is_live_api": False,
            "is_fallback": False,
            "api_error": friendly_msg,
            "api_updated_date": None,
            "status_code": http_code,
            "coverage_note": DATA_COVERAGE_NOTE,
            "message": friendly_msg,
        }

    if api_res["matched"] and api_res["raw_record"] is not None:
        normalized_record = normalize_live_api_company(
            api_res["raw_record"],
            updated_date=api_res.get("updated_date"),
        )
        return {
            "record": normalized_record,
            "lookup_source": "DATA_GOV_LIVE_API",
            "error_type": None,
            "is_live_api": True,
            "is_fallback": False,
            "api_error": None,
            "api_updated_date": api_res.get("updated_date"),
            "status_code": 200,
            "coverage_note": api_res.get("coverage_note", DATA_COVERAGE_NOTE),
            "message": "Verified via official data.gov.in Company Master Data.",
        }

    return {
        "record": None,
        "lookup_source": "DATA_GOV_LIVE_API",
        "error_type": None,
        "is_live_api": True,
        "is_fallback": False,
        "api_error": None,
        "api_updated_date": api_res.get("updated_date"),
        "status_code": 404,
        "coverage_note": api_res.get("coverage_note", DATA_COVERAGE_NOTE),
        "message": API_NOT_FOUND_MESSAGE,
    }


def lookup_llp_by_llpin(normalized_llpin: str) -> dict | None:
    """Look up a single LLP record by canonical or compact LLPIN."""
    compact = normalized_llpin.replace("-", "")
    candidates = list(dict.fromkeys([normalized_llpin, compact]))
    record = (
        db.session.query(LLP)
        .options(joinedload(LLP.source))
        .filter(LLP.llpin.in_(candidates))
        .first()
    )
    return record.to_dict() if record else None


def bulk_lookup_records(
    cin_identifiers: list[str],
    llpin_identifiers: list[str],
) -> tuple[dict[str, dict], dict[str, dict]]:
    """Query live data.gov.in API for CINs (local DB fallback on outage) and PostgreSQL for LLPINs."""
    companies_by_cin: dict[str, dict] = {}
    llps_by_llpin: dict[str, dict] = {}

    unique_cins = list(dict.fromkeys(c for c in cin_identifiers if c))
    live_cap = int(current_app.config.get("BULK_VALIDATE_LIVE_CIN_LIMIT", 15)) if current_app else 15

    # Local fallback map fetched only when needed (exceeded batch cap or API unavailable)
    overflow_cins = unique_cins[live_cap:]
    local_overflow_map: dict[str, dict] = {}
    if overflow_cins:
        for row in (
            db.session.query(Company)
            .options(joinedload(Company.source))
            .filter(Company.cin.in_(overflow_cins))
            .all()
        ):
            local_overflow_map[row.cin.upper()] = row.to_dict()

    live_cins = unique_cins[:live_cap]
    if len(live_cins) > 1 and current_app:
        app_obj = current_app._get_current_object()

        def _worker(target_cin: str) -> tuple[str, dict]:
            with app_obj.app_context():
                try:
                    return target_cin, lookup_company_live_or_fallback(target_cin)
                finally:
                    db.session.remove()

        with ThreadPoolExecutor(max_workers=min(6, len(live_cins))) as pool:
            live_results = list(pool.map(_worker, live_cins))
    else:
        live_results = [(cin, lookup_company_live_or_fallback(cin)) for cin in live_cins]

    for cin, res in live_results:
        meta = {
            "lookup_source": res["lookup_source"],
            "error_type": res.get("error_type"),
            "is_live_api": res["is_live_api"],
            "is_fallback": res["is_fallback"],
            "api_error": res.get("api_error"),
            "api_updated_date": res.get("api_updated_date"),
            "coverage_note": res.get("coverage_note"),
            "message": res["message"],
        }
        if res["record"] is not None:
            companies_by_cin[cin] = {**res["record"], "_lookup_meta": meta}
        else:
            companies_by_cin[cin] = {"_not_found_meta": meta}

    for cin in overflow_cins:
        local_rec = local_overflow_map.get(cin)
        if local_rec is not None:
            meta = {
                "lookup_source": "LOCAL_FALLBACK",
                "is_live_api": False,
                "is_fallback": True,
                "api_error": None,
                "message": (
                    f"Batch live API lookup is capped at {live_cap} unique CINs per request; "
                    "showing matching local PostgreSQL snapshot record."
                ),
            }
            companies_by_cin[cin] = {**local_rec, "_lookup_meta": meta}
        else:
            companies_by_cin[cin] = {
                "_not_found_meta": {
                    "lookup_source": "SKIPPED_BULK_LIMIT",
                    "is_live_api": False,
                    "is_fallback": False,
                    "api_error": None,
                    "message": (
                        f"Batch live API lookup is limited to {live_cap} unique CINs per request; "
                        "check individual CINs in Directory Search for live data.gov.in details."
                    ),
                }
            }

    unique_llpin_variants: list[str] = []
    for llpin in llpin_identifiers:
        if not llpin:
            continue
        unique_llpin_variants.append(llpin)
        compact = llpin.replace("-", "")
        if compact != llpin:
            unique_llpin_variants.append(compact)
    unique_llpin_variants = list(dict.fromkeys(unique_llpin_variants))

    if unique_llpin_variants:
        llp_rows = (
            db.session.query(LLP)
            .options(joinedload(LLP.source))
            .filter(LLP.llpin.in_(unique_llpin_variants))
            .all()
        )
        for row in llp_rows:
            key_upper = row.llpin.upper()
            llps_by_llpin[key_upper] = row.to_dict()
            if "-" not in key_upper and len(key_upper) == 7:
                llps_by_llpin[f"{key_upper[:3]}-{key_upper[3:]}"] = row.to_dict()

    return companies_by_cin, llps_by_llpin


def _apply_company_filters(query, *, q: str = "", status: str = "", state: str = "", category: str = "", company_class: str = ""):
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Company.cin.ilike(term),
                Company.company_name.ilike(term),
                Company.roc_code.ilike(term),
            )
        )
    if status:
        query = query.filter(Company.company_status.ilike(status.strip()))
    if state:
        query = query.filter(
            or_(
                Company.registered_state.ilike(state.strip()),
                Company.state_code.ilike(state.strip()),
            )
        )
    if category:
        query = query.filter(Company.company_category.ilike(category.strip()))
    if company_class:
        query = query.filter(Company.company_class.ilike(company_class.strip()))
    return query


def list_companies(
    *,
    page: int = 1,
    per_page: int = 20,
    q: str = "",
    status: str = "",
    state: str = "",
    category: str = "",
    company_class: str = "",
) -> dict:
    """Return paginated company records and filter metadata."""
    safe_page = max(1, page)
    safe_per_page = max(1, min(per_page, 100))

    base_query = db.session.query(Company).options(joinedload(Company.source))
    filtered = _apply_company_filters(
        base_query, q=q, status=status, state=state, category=category, company_class=company_class
    )
    total = filtered.count()
    items = (
        filtered.order_by(Company.updated_at.desc(), Company.id.desc())
        .offset((safe_page - 1) * safe_per_page)
        .limit(safe_per_page)
        .all()
    )
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page) if total > 0 else 0

    return {
        "items": [item.to_dict() for item in items],
        "pagination": {
            "page": safe_page,
            "per_page": safe_per_page,
            "total": total,
            "total_pages": total_pages,
        },
    }


def _apply_llp_filters(query, *, q: str = "", status: str = "", state: str = "", district: str = ""):
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                LLP.llpin.ilike(term),
                LLP.llp_name.ilike(term),
                LLP.roc_code.ilike(term),
                LLP.district.ilike(term),
            )
        )
    if status:
        query = query.filter(LLP.llp_status.ilike(status.strip()))
    if state:
        query = query.filter(LLP.registered_state.ilike(state.strip()))
    if district:
        query = query.filter(LLP.district.ilike(district.strip()))
    return query


def list_llps(
    *,
    page: int = 1,
    per_page: int = 20,
    q: str = "",
    status: str = "",
    state: str = "",
    district: str = "",
) -> dict:
    """Return paginated LLP records."""
    safe_page = max(1, page)
    safe_per_page = max(1, min(per_page, 100))

    base_query = db.session.query(LLP).options(joinedload(LLP.source))
    filtered = _apply_llp_filters(base_query, q=q, status=status, state=state, district=district)
    total = filtered.count()
    items = (
        filtered.order_by(LLP.updated_at.desc(), LLP.id.desc())
        .offset((safe_page - 1) * safe_per_page)
        .limit(safe_per_page)
        .all()
    )
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page) if total > 0 else 0

    return {
        "items": [item.to_dict() for item in items],
        "pagination": {
            "page": safe_page,
            "per_page": safe_per_page,
            "total": total,
            "total_pages": total_pages,
        },
    }


def _safe_csv_val(val) -> str:
    if val is None:
        return ""
    text_val = str(val)
    if FORMULA_TRIGGER_RE.match(text_val) and not re.fullmatch(r"-\d+(\.\d+)?", text_val):
        return f"'{text_val}"
    return text_val


def export_companies_csv(*, q: str = "", status: str = "", state: str = "", category: str = "", company_class: str = "", max_rows: int = 5000) -> str:
    """Generate formula-safe CSV export from PostgreSQL companies matching filters."""
    query = _apply_company_filters(
        db.session.query(Company).options(joinedload(Company.source)),
        q=q,
        status=status,
        state=state,
        category=category,
        company_class=company_class,
    )
    rows = query.order_by(Company.id.asc()).limit(max_rows).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "CIN",
            "Company Name",
            "Status",
            "Listing Status",
            "Class",
            "Category",
            "Subcategory",
            "Incorporation Date",
            "State Code",
            "Registered State",
            "ROC Code",
            "Authorized Capital",
            "Paid-up Capital",
            "NIC Code",
            "Industrial Classification",
            "Registered Office Address",
            "Data Source",
        ]
    )
    for c in rows:
        writer.writerow(
            [
                _safe_csv_val(c.cin),
                _safe_csv_val(c.company_name),
                _safe_csv_val(c.company_status),
                _safe_csv_val(c.listing_status),
                _safe_csv_val(c.company_class),
                _safe_csv_val(c.company_category),
                _safe_csv_val(c.company_subcategory),
                _safe_csv_val(c.incorporation_date.isoformat() if c.incorporation_date else ""),
                _safe_csv_val(c.state_code),
                _safe_csv_val(c.registered_state),
                _safe_csv_val(c.roc_code),
                _safe_csv_val(c.authorized_capital),
                _safe_csv_val(c.paid_up_capital),
                _safe_csv_val(c.nic_code),
                _safe_csv_val(c.industrial_classification),
                _safe_csv_val(c.registered_office_address),
                _safe_csv_val(c.source.source_name if c.source else ""),
            ]
        )
    return buf.getvalue()


def export_llps_csv(*, q: str = "", status: str = "", state: str = "", district: str = "", max_rows: int = 50000) -> str:
    """Generate formula-safe CSV export from PostgreSQL llps matching filters."""
    query = _apply_llp_filters(
        db.session.query(LLP).options(joinedload(LLP.source)),
        q=q,
        status=status,
        state=state,
        district=district,
    )
    rows = query.order_by(LLP.id.asc()).limit(max_rows).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "LLPIN",
            "LLP Name",
            "Status",
            "Incorporation Date",
            "Registered State",
            "District",
            "ROC Code",
            "Obligation of Contribution",
            "Partners",
            "Designated Partners",
            "Industrial Activity",
            "Registered Office Address",
            "Data Source",
        ]
    )
    for item in rows:
        writer.writerow(
            [
                _safe_csv_val(item.llpin),
                _safe_csv_val(item.llp_name),
                _safe_csv_val(item.llp_status),
                _safe_csv_val(item.incorporation_date.isoformat() if item.incorporation_date else ""),
                _safe_csv_val(item.registered_state),
                _safe_csv_val(item.district),
                _safe_csv_val(item.roc_code),
                _safe_csv_val(item.obligation_of_contribution),
                _safe_csv_val(item.number_of_partners),
                _safe_csv_val(item.number_of_designated_partners),
                _safe_csv_val(item.industrial_activity),
                _safe_csv_val(item.registered_office_address),
                _safe_csv_val(item.source.source_name if item.source else ""),
            ]
        )
    return buf.getvalue()


def export_import_rejected_csv(import_id: int) -> str | None:
    """Generate formula-safe CSV report of rejected rows for a dataset import."""
    record = db.session.query(DatasetImport).filter(DatasetImport.id == import_id).first()
    if record is None:
        return None

    rejected = record.rejected_rows if isinstance(record.rejected_rows, list) else []
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Import ID", "Row Number", "Identifier", "Failure Reason", "Raw Record JSON"])
    import json

    for entry in rejected:
        writer.writerow(
            [
                record.id,
                _safe_csv_val(entry.get("row")),
                _safe_csv_val(entry.get("identifier")),
                _safe_csv_val(entry.get("reason")),
                _safe_csv_val(json.dumps(entry.get("raw") or {}, ensure_ascii=False)),
            ]
        )
    return buf.getvalue()


def list_dataset_imports(*, page: int = 1, per_page: int = 20) -> dict:
    safe_page = max(1, page)
    safe_per_page = max(1, min(per_page, 100))
    query = db.session.query(DatasetImport).options(joinedload(DatasetImport.source))
    total = query.count()
    items = (
        query.order_by(DatasetImport.imported_at.desc(), DatasetImport.id.desc())
        .offset((safe_page - 1) * safe_per_page)
        .limit(safe_per_page)
        .all()
    )
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page) if total > 0 else 0
    return {
        "items": [item.to_dict() for item in items],
        "pagination": {
            "page": safe_page,
            "per_page": safe_per_page,
            "total": total,
            "total_pages": total_pages,
        },
    }


def get_dataset_import(import_id: int) -> dict | None:
    item = (
        db.session.query(DatasetImport)
        .options(joinedload(DatasetImport.source))
        .filter(DatasetImport.id == import_id)
        .first()
    )
    return item.to_dict() if item else None


def list_data_sources() -> list[dict]:
    sources = db.session.query(DataSource).order_by(DataSource.created_at.desc()).all()
    company_counts = dict(
        db.session.query(Company.source_id, func.count(Company.id))
        .group_by(Company.source_id)
        .all()
    )
    llp_counts = dict(
        db.session.query(LLP.source_id, func.count(LLP.id))
        .group_by(LLP.source_id)
        .all()
    )
    results = []
    for src in sources:
        item = src.to_dict()
        item["company_count"] = int(company_counts.get(src.id, 0))
        item["llp_count"] = int(llp_counts.get(src.id, 0))
        results.append(item)
    return results


def get_dataset_statistics() -> dict:
    """Compute real database-derived statistics from PostgreSQL."""
    total_companies = db.session.query(func.count(Company.id)).scalar() or 0
    total_llps = db.session.query(func.count(LLP.id)).scalar() or 0

    status_rows = (
        db.session.query(Company.company_status, func.count(Company.id))
        .group_by(Company.company_status)
        .order_by(func.count(Company.id).desc())
        .all()
    )
    company_status_distribution = [
        {"status": row[0] or "Unknown", "count": int(row[1])} for row in status_rows
    ]
    active_companies = sum(
        row["count"]
        for row in company_status_distribution
        if str(row["status"]).strip().lower() == "active"
    )
    inactive_or_other_companies = max(0, int(total_companies) - active_companies)

    llp_status_rows = (
        db.session.query(LLP.llp_status, func.count(LLP.id))
        .group_by(LLP.llp_status)
        .order_by(func.count(LLP.id).desc())
        .all()
    )
    llp_status_distribution = [
        {"status": row[0] or "Unknown", "count": int(row[1])} for row in llp_status_rows
    ]

    category_rows = (
        db.session.query(Company.company_category, func.count(Company.id))
        .group_by(Company.company_category)
        .order_by(func.count(Company.id).desc())
        .limit(15)
        .all()
    )
    company_categories = [{"category": row[0] or "Unspecified", "count": int(row[1])} for row in category_rows]

    class_rows = (
        db.session.query(Company.company_class, func.count(Company.id))
        .group_by(Company.company_class)
        .order_by(func.count(Company.id).desc())
        .limit(15)
        .all()
    )
    company_classes = [{"company_class": row[0] or "Unspecified", "count": int(row[1])} for row in class_rows]

    state_rows = (
        db.session.query(Company.registered_state, func.count(Company.id))
        .group_by(Company.registered_state)
        .order_by(func.count(Company.id).desc())
        .limit(20)
        .all()
    )
    state_distribution = [{"state": row[0] or "Unspecified", "count": int(row[1])} for row in state_rows]

    company_roc_rows = (
        db.session.query(Company.roc_code, func.count(Company.id))
        .group_by(Company.roc_code)
        .order_by(func.count(Company.id).desc())
        .limit(20)
        .all()
    )
    company_roc_distribution = [
        {"roc": row[0] or "Unspecified", "count": int(row[1])} for row in company_roc_rows
    ]

    llp_state_rows = (
        db.session.query(LLP.registered_state, func.count(LLP.id))
        .group_by(LLP.registered_state)
        .order_by(func.count(LLP.id).desc())
        .limit(20)
        .all()
    )
    llp_state_distribution = [
        {"state": row[0] or "Unspecified", "count": int(row[1])} for row in llp_state_rows
    ]

    llp_roc_rows = (
        db.session.query(LLP.roc_code, func.count(LLP.id))
        .group_by(LLP.roc_code)
        .order_by(func.count(LLP.id).desc())
        .limit(20)
        .all()
    )
    llp_roc_distribution = [
        {"roc": row[0] or "Unspecified", "count": int(row[1])} for row in llp_roc_rows
    ]

    active_llps = sum(
        row["count"]
        for row in llp_status_distribution
        if str(row["status"]).strip().lower() == "active"
    )

    recent_import_rows = (
        db.session.query(DatasetImport)
        .options(joinedload(DatasetImport.source))
        .order_by(DatasetImport.imported_at.desc(), DatasetImport.id.desc())
        .limit(10)
        .all()
    )
    recent_imports = [row.to_dict() for row in recent_import_rows]
    latest_import = recent_import_rows[0] if recent_import_rows else None

    import_totals = db.session.query(
        func.count(DatasetImport.id),
        func.coalesce(func.sum(DatasetImport.inserted_records), 0),
        func.coalesce(func.sum(DatasetImport.updated_records), 0),
        func.coalesce(func.sum(DatasetImport.failed_records), 0),
    ).first()
    import_status_rows = (
        db.session.query(DatasetImport.status, func.count(DatasetImport.id))
        .group_by(DatasetImport.status)
        .all()
    )
    status_counts = {str(r[0]).upper(): int(r[1]) for r in import_status_rows}

    return {
        "total_companies": int(total_companies),
        "local_fallback_companies": int(total_companies),
        "total_llps": int(total_llps),
        "total_records": int(total_companies) + int(total_llps),
        "cin_lookup_mode": "LIVE_DATA_GOV_API",
        "bulk_cin_import_enabled": bool(current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False))
        if current_app
        else False,
        "active_companies": active_companies,
        "inactive_or_other_companies": inactive_or_other_companies,
        "active_llps": active_llps,
        "inactive_or_other_llps": max(0, int(total_llps) - active_llps),
        "company_status_distribution": company_status_distribution,
        "llp_status_distribution": llp_status_distribution,
        "company_categories": company_categories,
        "company_classes": company_classes,
        "state_distribution": state_distribution,
        "company_roc_distribution": company_roc_distribution,
        "llp_state_distribution": llp_state_distribution,
        "llp_roc_distribution": llp_roc_distribution,
        "data_sources": list_data_sources(),
        "recent_imports": recent_imports,
        "import_summary": {
            "total_imports": int(import_totals[0]) if import_totals else 0,
            "completed_imports": status_counts.get("COMPLETED", 0),
            "partial_imports": status_counts.get("PARTIAL", 0),
            "failed_imports": status_counts.get("FAILED", 0),
            "total_inserted": int(import_totals[1]) if import_totals else 0,
            "total_updated": int(import_totals[2]) if import_totals else 0,
            "total_failed_rows": int(import_totals[3]) if import_totals else 0,
        },
        "last_import": latest_import.to_dict() if latest_import else None,
        "last_import_date": (
            latest_import.imported_at.isoformat() if latest_import and latest_import.imported_at else None
        ),
        "dataset_coverage_note": (
            "CIN searches query the official data.gov.in API live (existing PostgreSQL company rows are preserved as read-only fallback); "
            "LLPIN searches query the imported PostgreSQL LLP dataset. "
            + DATA_COVERAGE_NOTE
        ),
    }
