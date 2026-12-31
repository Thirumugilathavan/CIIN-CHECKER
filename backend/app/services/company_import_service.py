"""Company master data normalization, deduplication, and non-destructive PostgreSQL upsert pipeline."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import Company, DataSource, DatasetImport
from app.services.cin_validator import validate_cin
from app.services.data_gov_client import DATA_COVERAGE_NOTE, DataGovApiError, fetch_company_master_page
from app.services.file_parser import apply_column_mapping
from app.utils.state_codes import get_state_info

DATA_GOV_SOURCE_NAME = "data.gov.in — RoC-wise Company Master Data"
DATA_GOV_RESOURCE_URL = "https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a"
MANUAL_COMPANY_SOURCE_NAME = "Manual Company Dataset Upload"

NULL_SENTINELS = {"", "na", "n/a", "null", "none", "-", "--"}
COMPANY_COMPARE_FIELDS = (
    "company_name",
    "company_status",
    "listing_status",
    "company_class",
    "company_category",
    "company_subcategory",
    "incorporation_date",
    "registration_year",
    "state_code",
    "registered_state",
    "roc_code",
    "authorized_capital",
    "paid_up_capital",
    "registered_office_address",
    "indian_foreign_company",
    "nic_code",
    "industrial_classification",
)


def _clean_text(val: Any, max_len: int | None = None) -> str | None:
    if val is None:
        return None
    text = str(val).strip()
    if text.lower() in NULL_SENTINELS:
        return None
    if max_len and len(text) > max_len:
        return text[:max_len]
    return text


def _parse_decimal(val: Any) -> Decimal | None:
    if val is None:
        return None
    text = str(val).strip().replace(",", "")
    if text.lower() in NULL_SENTINELS:
        return None
    try:
        dec = Decimal(text)
        if dec.is_nan() or dec.is_infinite():
            return None
        return dec.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


def _parse_date(val: Any) -> date | None:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    text = str(val).strip()
    if text.lower() in NULL_SENTINELS:
        return None
    if "T" in text:
        text = text.split("T", 1)[0]
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d-%b-%Y", "%d %b %Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _normalize_state_fields(cin: str, raw_state: str | None) -> tuple[str | None, str | None]:
    cin_state = cin[6:8] if len(cin) == 21 and cin[6:8].isalpha() else None
    state_info = get_state_info(cin_state) if cin_state else None
    state_code = cin_state if (state_info or (cin_state and len(cin_state) == 2)) else None

    cleaned_raw = _clean_text(raw_state, 100)
    if cleaned_raw:
        if len(cleaned_raw) == 2 and cleaned_raw.isalpha():
            mapped = get_state_info(cleaned_raw.upper())
            registered_state = mapped.state_name if mapped else cleaned_raw.upper()
            if not state_code:
                state_code = cleaned_raw.upper()
        else:
            registered_state = cleaned_raw.title()
    else:
        registered_state = state_info.state_name if state_info else None

    return state_code, registered_state


def _get_field(row: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        if key in row and row[key] is not None:
            return row[key]
    return None


def normalize_company_record(raw_row: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    """Normalize either an API record or normalized CSV/XLSX company row."""
    raw_cin = _get_field(raw_row, "CIN", "cin", "corporate_identification_number")
    if raw_cin is None or not str(raw_cin).strip():
        return None, "Missing CIN field."

    cin_validation = validate_cin(str(raw_cin))
    normalized_cin = cin_validation["normalized_identifier"]
    if not cin_validation["format_valid"]:
        err_msg = (
            cin_validation["errors"][0]["reason"]
            if cin_validation["errors"]
            else "Invalid CIN format."
        )
        return None, f"CIN '{normalized_cin}': {err_msg}"

    company_name = _clean_text(
        _get_field(raw_row, "CompanyName", "companyname", "company_name", "name")
    )
    if not company_name:
        return None, f"CIN '{normalized_cin}': Missing CompanyName."

    inc_date = _parse_date(
        _get_field(
            raw_row,
            "CompanyRegistrationdate_date",
            "companyregistrationdate_date",
            "incorporation_date",
            "registration_date",
            "date_of_incorporation",
        )
    )
    reg_year = inc_date.year if inc_date else cin_validation["decoded"]["incorporation_year"]

    raw_state = _get_field(
        raw_row,
        "CompanyStateCode",
        "companystatecode",
        "registered_state",
        "company_state",
        "state",
        "state_name",
    )
    state_code, registered_state = _normalize_state_fields(normalized_cin, raw_state)

    raw_nic = _clean_text(_get_field(raw_row, "nic_code", "nic"), 20)
    if raw_nic is None and cin_validation["decoded"]:
        raw_nic = cin_validation["decoded"]["industry_code"]

    safe_raw = {
        str(k): (v.isoformat() if isinstance(v, (date, datetime)) else (str(v) if v is not None else None))
        for k, v in raw_row.items()
    }

    normalized = {
        "cin": normalized_cin,
        "company_name": company_name,
        "company_status": _clean_text(
            _get_field(raw_row, "CompanyStatus", "companystatus", "company_status", "status"),
            100,
        ),
        "listing_status": _clean_text(
            _get_field(raw_row, "Listingstatus", "listingstatus", "listing_status"),
            100,
        ),
        "company_class": _clean_text(
            _get_field(raw_row, "CompanyClass", "companyclass", "company_class", "class"),
            100,
        ),
        "company_category": _clean_text(
            _get_field(raw_row, "CompanyCategory", "companycategory", "company_category", "category"),
            150,
        ),
        "company_subcategory": _clean_text(
            _get_field(
                raw_row,
                "CompanySubCategory",
                "companysubcategory",
                "company_subcategory",
                "subcategory",
            ),
            150,
        ),
        "incorporation_date": inc_date,
        "registration_year": reg_year,
        "state_code": state_code,
        "registered_state": registered_state,
        "roc_code": _clean_text(
            _get_field(raw_row, "CompanyROCcode", "companyroccode", "roc_code", "company_roc", "roc"),
            100,
        ),
        "authorized_capital": _parse_decimal(
            _get_field(raw_row, "AuthorizedCapital", "authorizedcapital", "authorized_capital")
        ),
        "paid_up_capital": _parse_decimal(
            _get_field(raw_row, "PaidupCapital", "paidupcapital", "paid_up_capital")
        ),
        "registered_office_address": _clean_text(
            _get_field(
                raw_row,
                "Registered_Office_Address",
                "registered_office_address",
                "company_address",
                "address",
            )
        ),
        "indian_foreign_company": _clean_text(
            _get_field(
                raw_row,
                "CompanyIndian/Foreign Company",
                "companyindianforeign_company",
                "indian_foreign_company",
            ),
            100,
        ),
        "nic_code": raw_nic,
        "industrial_classification": _clean_text(
            _get_field(
                raw_row,
                "CompanyIndustrialClassification",
                "companyindustrialclassification",
                "industrial_classification",
            )
        ),
        "raw_source_data": safe_raw,
    }
    return normalized, None


def normalize_live_api_company(
    raw_row: dict[str, Any],
    *,
    updated_date: str | None = None,
) -> dict[str, Any] | None:
    """Normalize a live data.gov.in API record into JSON-ready response shape without DB persistence."""
    normalized, err = normalize_company_record(raw_row)
    if err or normalized is None:
        return None

    return {
        "id": None,
        "cin": normalized["cin"],
        "company_name": normalized["company_name"],
        "company_status": normalized["company_status"],
        "listing_status": normalized["listing_status"],
        "company_class": normalized["company_class"],
        "company_category": normalized["company_category"],
        "company_subcategory": normalized["company_subcategory"],
        "incorporation_date": (
            normalized["incorporation_date"].isoformat()
            if normalized["incorporation_date"]
            else None
        ),
        "registration_year": normalized["registration_year"],
        "state_code": normalized["state_code"],
        "registered_state": normalized["registered_state"],
        "roc_code": normalized["roc_code"],
        "authorized_capital": (
            str(normalized["authorized_capital"])
            if normalized["authorized_capital"] is not None
            else None
        ),
        "paid_up_capital": (
            str(normalized["paid_up_capital"])
            if normalized["paid_up_capital"] is not None
            else None
        ),
        "registered_office_address": normalized["registered_office_address"],
        "indian_foreign_company": normalized["indian_foreign_company"],
        "nic_code": normalized["nic_code"],
        "industrial_classification": normalized["industrial_classification"],
        "source_id": None,
        "source": {
            "source_name": f"{DATA_GOV_SOURCE_NAME} (Live API)",
            "source_type": "LIVE_API",
            "source_url": DATA_GOV_RESOURCE_URL,
        },
        "last_verified_at": updated_date,
        "created_at": None,
        "updated_at": None,
    }


def _get_or_create_source(
    source_name: str,
    source_type: str,
    source_url: str | None,
    description: str,
) -> DataSource:
    source = db.session.query(DataSource).filter(DataSource.source_name == source_name).first()
    if source is None:
        source = DataSource(
            source_name=source_name,
            source_type=source_type,
            source_url=source_url,
            description=description,
        )
        db.session.add(source)
        db.session.flush()
    return source


def _upsert_non_destructive_company(
    existing: Company,
    rec: dict[str, Any],
    source_id: int,
    now: datetime,
) -> bool:
    """Update only non-null incoming fields that differ; preserve existing non-null DB fields."""
    changed = False
    for field in COMPANY_COMPARE_FIELDS:
        incoming = rec.get(field)
        if incoming is None:
            continue
        if getattr(existing, field) != incoming:
            setattr(existing, field, incoming)
            changed = True

    if changed:
        existing.raw_source_data = rec["raw_source_data"]
        existing.source_id = source_id
        existing.last_verified_at = now
        existing.updated_at = now
    return changed


def _upsert_company_batch(
    rows: list[dict[str, Any]],
    source_id: int,
    seen_cins_in_import: set[str] | None,
    sample_errors: list[dict[str, Any]],
    rejected_rows: list[dict[str, Any]],
    row_offset: int = 0,
) -> dict[str, int]:
    """Normalize and non-destructively upsert a batch of company records inside PostgreSQL."""
    now = datetime.now(timezone.utc)
    counts = {"inserted": 0, "updated": 0, "skipped": 0, "failed": 0}
    valid_records: list[tuple[int, dict[str, Any]]] = []
    batch_seen: set[str] = seen_cins_in_import if seen_cins_in_import is not None else set()

    for idx, raw_row in enumerate(rows, start=1):
        row_num = row_offset + idx
        normalized, err = normalize_company_record(raw_row)
        if err or normalized is None:
            counts["failed"] += 1
            raw_cin = str(_get_field(raw_row, "CIN", "cin", "corporate_identification_number") or "").strip()
            if len(sample_errors) < 25:
                sample_errors.append({"row": row_num, "cin": raw_cin, "reason": err or "Invalid record"})
            if len(rejected_rows) < 500:
                rejected_rows.append(
                    {
                        "row": row_num,
                        "identifier": raw_cin,
                        "reason": err or "Invalid record",
                        "raw": {str(k): ("" if v is None else str(v)) for k, v in raw_row.items()},
                    }
                )
            continue

        cin = normalized["cin"]
        if cin in batch_seen:
            counts["skipped"] += 1
            continue

        batch_seen.add(cin)
        valid_records.append((row_num, normalized))

    if not valid_records:
        return counts

    cins = [rec["cin"] for _, rec in valid_records]
    existing_map = {
        row.cin: row
        for row in db.session.query(Company).filter(Company.cin.in_(cins)).all()
    }

    new_objects: list[Company] = []
    for _, rec in valid_records:
        cin = rec["cin"]
        existing = existing_map.get(cin)
        if existing is not None:
            if _upsert_non_destructive_company(existing, rec, source_id, now):
                counts["updated"] += 1
            else:
                counts["skipped"] += 1
        else:
            company = Company(**rec, source_id=source_id, last_verified_at=now)
            new_objects.append(company)
            existing_map[cin] = company
            counts["inserted"] += 1

    if new_objects:
        db.session.add_all(new_objects)

    try:
        db.session.flush()
    except SQLAlchemyError:
        db.session.rollback()
        counts["inserted"] = 0
        counts["updated"] = 0
        counts["skipped"] = 0
        for row_num, rec in valid_records:
            cin = rec["cin"]
            try:
                with db.session.begin_nested():
                    existing = db.session.query(Company).filter(Company.cin == cin).first()
                    if existing is not None:
                        if _upsert_non_destructive_company(existing, rec, source_id, now):
                            counts["updated"] += 1
                        else:
                            counts["skipped"] += 1
                    else:
                        db.session.add(Company(**rec, source_id=source_id, last_verified_at=now))
                        counts["inserted"] += 1
            except SQLAlchemyError as exc:
                counts["failed"] += 1
                if len(sample_errors) < 25:
                    sample_errors.append({"row": row_num, "cin": cin, "reason": f"Database error: {type(exc).__name__}"})
                if len(rejected_rows) < 500:
                    rejected_rows.append(
                        {"row": row_num, "identifier": cin, "reason": f"Database error: {type(exc).__name__}", "raw": {}}
                    )

    return counts


def import_companies_from_api(
    *,
    limit: int = 10,
    page_size: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    """Controlled paginated import from data.gov.in Company Master Data API."""
    capped_limit = max(1, min(int(limit), 100))
    capped_page_size = max(1, min(int(page_size), 100))
    current_offset = max(0, int(offset))

    started_at = datetime.now(timezone.utc)
    source = _get_or_create_source(
        DATA_GOV_SOURCE_NAME,
        "API",
        DATA_GOV_RESOURCE_URL,
        f"Official OGD / MCA RoC-wise Company Master Data API. {DATA_COVERAGE_NOTE}",
    )

    import_log = DatasetImport(
        dataset_name="RoC Company Master Data (data.gov.in)",
        import_type="API",
        filename=f"{DATA_GOV_RESOURCE_URL} (offset={current_offset}, limit={capped_limit})",
        started_at=started_at,
        total_records=0,
        inserted_records=0,
        updated_records=0,
        skipped_records=0,
        failed_records=0,
        status="RUNNING",
        source_id=source.id,
    )
    db.session.add(import_log)
    db.session.commit()

    seen_cins: set[str] = set()
    sample_errors: list[dict[str, Any]] = []
    rejected_rows: list[dict[str, Any]] = []
    api_total_available = None
    api_updated_date = None
    fetched_total = 0
    pages_processed = 0

    try:
        remaining = capped_limit
        while remaining > 0:
            batch_limit = min(capped_page_size, remaining)
            page = fetch_company_master_page(limit=batch_limit, offset=current_offset)
            records = page["records"]
            api_total_available = page.get("total")
            api_updated_date = page.get("updated_date")

            if not records:
                break

            batch_counts = _upsert_company_batch(
                records,
                source.id,
                seen_cins,
                sample_errors,
                rejected_rows,
                row_offset=fetched_total,
            )
            fetched_total += len(records)

            import_log.total_records = fetched_total
            import_log.inserted_records += batch_counts["inserted"]
            import_log.updated_records += batch_counts["updated"]
            import_log.skipped_records += batch_counts["skipped"]
            import_log.failed_records += batch_counts["failed"]
            db.session.commit()

            pages_processed += 1
            current_offset += len(records)
            remaining -= len(records)
            if len(records) < batch_limit:
                break

        now = datetime.now(timezone.utc)
        source.last_synced_at = now
        import_log.completed_at = now
        import_log.imported_at = now
        succeeded = import_log.inserted_records + import_log.updated_records + import_log.skipped_records
        if import_log.failed_records == 0:
            import_log.status = "COMPLETED"
        elif succeeded > 0:
            import_log.status = "PARTIAL"
        else:
            import_log.status = "FAILED"
        import_log.error_summary = {
            "sample_errors": sample_errors,
            "last_offset": current_offset,
            "api_updated_date": api_updated_date,
            "api_total_available": api_total_available,
            "coverage_note": DATA_COVERAGE_NOTE,
        }
        import_log.rejected_rows = rejected_rows if rejected_rows else None
        db.session.commit()

        return {
            "import_record": import_log.to_dict(),
            "pages_processed": pages_processed,
            "next_offset": current_offset,
            "api_total_available": api_total_available,
            "api_updated_date": api_updated_date,
            "coverage_note": DATA_COVERAGE_NOTE,
        }
    except DataGovApiError as exc:
        now = datetime.now(timezone.utc)
        import_log.completed_at = now
        import_log.status = "PARTIAL" if pages_processed > 0 else "FAILED"
        import_log.error_summary = {
            "api_error": str(exc),
            "resume_offset": current_offset,
            "sample_errors": sample_errors,
        }
        import_log.rejected_rows = rejected_rows if rejected_rows else None
        db.session.commit()
        raise


def import_companies_from_rows(
    rows: list[dict[str, Any]],
    filename: str,
    import_type: str,
    column_mapping: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Import normalized CSV or XLSX company rows into PostgreSQL."""
    mapped_rows = apply_column_mapping(rows, column_mapping)
    started_at = datetime.now(timezone.utc)
    source = _get_or_create_source(
        MANUAL_COMPANY_SOURCE_NAME,
        import_type,
        None,
        "User-uploaded CSV/XLSX company master dataset.",
    )

    import_log = DatasetImport(
        dataset_name="Uploaded Company Master Dataset",
        import_type=import_type,
        filename=filename[:255],
        started_at=started_at,
        total_records=len(mapped_rows),
        inserted_records=0,
        updated_records=0,
        skipped_records=0,
        failed_records=0,
        status="RUNNING",
        source_id=source.id,
    )
    db.session.add(import_log)
    db.session.commit()

    seen_cins: set[str] = set()
    sample_errors: list[dict[str, Any]] = []
    rejected_rows: list[dict[str, Any]] = []
    chunk_size = 500

    for start in range(0, len(mapped_rows), chunk_size):
        chunk = mapped_rows[start : start + chunk_size]
        counts = _upsert_company_batch(
            chunk,
            source.id,
            seen_cins,
            sample_errors,
            rejected_rows,
            row_offset=start,
        )
        import_log.inserted_records += counts["inserted"]
        import_log.updated_records += counts["updated"]
        import_log.skipped_records += counts["skipped"]
        import_log.failed_records += counts["failed"]
        db.session.commit()

    now = datetime.now(timezone.utc)
    source.last_synced_at = now
    import_log.completed_at = now
    import_log.imported_at = now
    succeeded = import_log.inserted_records + import_log.updated_records + import_log.skipped_records
    if import_log.failed_records == 0:
        import_log.status = "COMPLETED"
    elif succeeded > 0:
        import_log.status = "PARTIAL"
    else:
        import_log.status = "FAILED"
    import_log.error_summary = {"sample_errors": sample_errors} if sample_errors else None
    import_log.rejected_rows = rejected_rows if rejected_rows else None

    db.session.commit()
    return {"import_record": import_log.to_dict()}
