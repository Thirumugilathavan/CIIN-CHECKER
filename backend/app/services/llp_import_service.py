"""LLP master data normalization, validation, and PostgreSQL upsert pipeline.

Supports manual CSV/XLSX imports exported from official MCA portals such as
https://mcacdm.nic.in/company-master-details (LLP Master Details tab, which is
CAPTCHA-gated for manual download) or data.gov.in open datasets.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import DataSource, DatasetImport, LLP
from app.services.llpin_validator import validate_llpin

LLP_MANUAL_SOURCE_NAME = "MCA CDM / Manual LLP Master Dataset"
LLP_OFFICIAL_PORTAL_URL = "https://mcacdm.nic.in/company-master-details"

NULL_SENTINELS = {"", "na", "n/a", "null", "none", "-", "--"}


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


def _parse_int(val: Any) -> int | None:
    if val is None:
        return None
    text = str(val).strip().replace(",", "")
    if text.lower() in NULL_SENTINELS:
        return None
    try:
        return int(float(text))
    except ValueError:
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


def _get_field(row: dict[str, Any], *keys: str) -> Any:
    for key in keys:
        if key in row and row[key] is not None:
            return row[key]
    return None


def normalize_llp_record(raw_row: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    """Normalize and validate an uploaded LLP dataset row."""
    raw_llpin = _get_field(
        raw_row,
        "llpin",
        "llp_identification_number",
        "llp_no",
        "llp_number",
        "cin_llpin",
        "id",
    )
    if raw_llpin is None or not str(raw_llpin).strip():
        return None, "Missing LLPIN field."

    validation = validate_llpin(str(raw_llpin))
    normalized_llpin = validation["normalized_identifier"]
    if not validation["format_valid"]:
        err_msg = validation["errors"][0]["reason"] if validation["errors"] else "Invalid LLPIN format."
        return None, f"LLPIN '{normalized_llpin}': {err_msg}"

    llp_name = _clean_text(
        _get_field(raw_row, "llp_name", "llpname", "name", "entity_name", "company_name")
    )
    if not llp_name:
        return None, f"LLPIN '{normalized_llpin}': Missing LLP name."

    inc_date = _parse_date(
        _get_field(
            raw_row,
            "incorporation_date",
            "date_of_incorporation",
            "registration_date",
            "llp_incorporation_date",
        )
    )

    raw_state = _clean_text(
        _get_field(raw_row, "registered_state", "state", "company_state", "llp_state"),
        100,
    )

    safe_raw = {
        str(k): (v.isoformat() if isinstance(v, (date, datetime)) else (str(v) if v is not None else None))
        for k, v in raw_row.items()
    }

    normalized = {
        "llpin": normalized_llpin,
        "llp_name": llp_name,
        "llp_status": _clean_text(
            _get_field(raw_row, "llp_status", "status", "llpstatus"),
            100,
        ),
        "incorporation_date": inc_date,
        "registered_state": raw_state.title() if raw_state else None,
        "roc_code": _clean_text(
            _get_field(raw_row, "roc_code", "roc", "roc_location", "companyroccode"),
            100,
        ),
        "registered_office_address": _clean_text(
            _get_field(raw_row, "registered_office_address", "address", "office_address")
        ),
        "obligation_of_contribution": _parse_decimal(
            _get_field(
                raw_row,
                "obligation_of_contribution",
                "total_obligation_of_contribution",
                "contribution",
            )
        ),
        "number_of_partners": _parse_int(
            _get_field(raw_row, "number_of_partners", "partners", "total_partners")
        ),
        "number_of_designated_partners": _parse_int(
            _get_field(
                raw_row,
                "number_of_designated_partners",
                "designated_partners",
            )
        ),
        "industrial_activity": _clean_text(
            _get_field(
                raw_row,
                "industrial_activity",
                "main_division_of_business_activity",
                "industrial_classification",
                "business_activity",
            )
        ),
        "raw_source_data": safe_raw,
    }
    return normalized, None


def import_llps_from_rows(rows: list[dict[str, Any]], filename: str, import_type: str) -> dict[str, Any]:
    """Validate, deduplicate, and upsert uploaded LLP CSV/XLSX rows into PostgreSQL."""
    started_at = datetime.now(timezone.utc)
    source = db.session.query(DataSource).filter(DataSource.source_name == LLP_MANUAL_SOURCE_NAME).first()
    if source is None:
        source = DataSource(
            source_name=LLP_MANUAL_SOURCE_NAME,
            source_type=import_type,
            source_url=LLP_OFFICIAL_PORTAL_URL,
            description=(
                "Manual CSV/XLSX import from official MCA CDM LLP Master Details exports "
                "or authorized open-government LLP spreadsheets."
            ),
        )
        db.session.add(source)
        db.session.flush()

    import_log = DatasetImport(
        dataset_name="LLP Master Dataset Upload",
        import_type=import_type,
        filename=filename[:255],
        started_at=started_at,
        total_records=len(rows),
        inserted_records=0,
        updated_records=0,
        skipped_records=0,
        failed_records=0,
        status="RUNNING",
        source_id=source.id,
    )
    db.session.add(import_log)
    db.session.flush()

    seen_llpins: set[str] = set()
    sample_errors: list[dict[str, Any]] = []
    valid_records: list[dict[str, Any]] = []

    for idx, raw_row in enumerate(rows, start=1):
        normalized, err = normalize_llp_record(raw_row)
        if err or normalized is None:
            import_log.failed_records += 1
            if len(sample_errors) < 25:
                sample_errors.append({"row": idx, "reason": err or "Invalid LLP record"})
            continue

        llpin = normalized["llpin"]
        if llpin in seen_llpins:
            import_log.skipped_records += 1
            continue

        seen_llpins.add(llpin)
        valid_records.append(normalized)

    if valid_records:
        llpin_keys = []
        for rec in valid_records:
            llpin_keys.append(rec["llpin"])
            llpin_keys.append(rec["llpin"].replace("-", ""))
        existing_rows = db.session.query(LLP).filter(LLP.llpin.in_(list(set(llpin_keys)))).all()
        existing_map: dict[str, LLP] = {}
        for row in existing_rows:
            existing_map[row.llpin.upper()] = row
            if "-" not in row.llpin and len(row.llpin) == 7:
                existing_map[f"{row.llpin[:3]}-{row.llpin[3:]}"] = row

        now = datetime.now(timezone.utc)
        for rec in valid_records:
            llpin = rec["llpin"]
            try:
                with db.session.begin_nested():
                    existing = existing_map.get(llpin)
                    if existing is not None:
                        for key, value in rec.items():
                            setattr(existing, key, value)
                        existing.source_id = source.id
                        existing.last_verified_at = now
                        existing.updated_at = now
                        import_log.updated_records += 1
                    else:
                        llp = LLP(
                            **rec,
                            source_id=source.id,
                            last_verified_at=now,
                        )
                        db.session.add(llp)
                        import_log.inserted_records += 1
                    db.session.flush()
            except SQLAlchemyError as exc:
                import_log.failed_records += 1
                if len(sample_errors) < 25:
                    sample_errors.append(
                        {"llpin": llpin, "reason": f"Database error: {type(exc).__name__}"}
                    )

    now = datetime.now(timezone.utc)
    source.last_synced_at = now
    import_log.completed_at = now
    import_log.imported_at = now
    succeeded = import_log.inserted_records + import_log.updated_records
    if import_log.failed_records == 0:
        import_log.status = "COMPLETED"
    elif succeeded > 0:
        import_log.status = "PARTIAL"
    else:
        import_log.status = "FAILED"
    import_log.error_summary = {"sample_errors": sample_errors} if sample_errors else None

    db.session.commit()
    return {"import_record": import_log.to_dict()}
