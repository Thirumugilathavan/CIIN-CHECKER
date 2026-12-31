"""LLP master data normalization, validation, and non-destructive PostgreSQL upsert pipeline.

Supports manual CSV/XLSX imports exported from official MCA portals such as
https://mcacdm.nic.in/company-master-details (LLP Master Details tab) or
authorized open-government spreadsheets.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import DataSource, DatasetImport, LLP
from app.services.file_parser import apply_column_mapping, normalize_header
from app.services.llpin_validator import validate_llpin

LLP_MANUAL_SOURCE_NAME = "MCA CDM / Manual LLP Master Dataset"
LLP_OFFICIAL_PORTAL_URL = "https://mcacdm.nic.in/company-master-details"

NULL_SENTINELS = {"", "na", "n/a", "null", "none", "-", "--"}
LLP_COMPARE_FIELDS = (
    "llp_name",
    "llp_status",
    "incorporation_date",
    "registered_state",
    "district",
    "roc_code",
    "registered_office_address",
    "obligation_of_contribution",
    "number_of_partners",
    "number_of_designated_partners",
    "industrial_activity",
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
    norm_row: dict[str, Any] = {}
    for k, v in raw_row.items():
        nk = normalize_header(k)
        if nk and (nk not in norm_row or norm_row[nk] in (None, "")):
            norm_row[nk] = v

    raw_llpin = _get_field(
        norm_row,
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
        _get_field(norm_row, "llp_name", "llpname", "name", "entity_name", "company_name")
    )

    inc_date = _parse_date(
        _get_field(
            norm_row,
            "incorporation_date",
            "company_registration_date",
            "date_of_incorporation",
            "registration_date",
            "llp_incorporation_date",
        )
    )

    raw_state = _clean_text(
        _get_field(norm_row, "registered_state", "company_state", "state", "llp_state"),
        100,
    )
    raw_district = _clean_text(
        _get_field(norm_row, "district", "company_district"),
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
            _get_field(norm_row, "llp_status", "company_status", "status", "llpstatus"),
            100,
        ),
        "incorporation_date": inc_date,
        "registered_state": raw_state.title() if raw_state else None,
        "district": raw_district.title() if raw_district else None,
        "roc_code": _clean_text(
            _get_field(norm_row, "roc_code", "company_roc", "roc", "roc_location", "companyroccode"),
            100,
        ),
        "registered_office_address": _clean_text(
            _get_field(norm_row, "registered_office_address", "company_address", "address", "office_address")
        ),
        "obligation_of_contribution": _parse_decimal(
            _get_field(
                norm_row,
                "obligation_of_contribution",
                "total_obligation_of_contribution",
                "contribution",
            )
        ),
        "number_of_partners": _parse_int(
            _get_field(norm_row, "number_of_partners", "partners", "total_partners")
        ),
        "number_of_designated_partners": _parse_int(
            _get_field(
                norm_row,
                "number_of_designated_partners",
                "designated_partners",
            )
        ),
        "industrial_activity": _clean_text(
            _get_field(
                norm_row,
                "industrial_activity",
                "company_industrial_classification",
                "main_division_of_business_activity",
                "industrial_classification",
                "business_activity",
            )
        ),
        "raw_source_data": safe_raw,
    }
    return normalized, None


def _upsert_non_destructive_llp(existing: LLP, rec: dict[str, Any], source_id: int, now: datetime) -> bool:
    """Update only non-null incoming fields that actually changed; never overwrite valid fields with blanks."""
    changed = False
    for field in LLP_COMPARE_FIELDS:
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


def import_llps_from_rows(
    rows: list[dict[str, Any]],
    filename: str,
    import_type: str,
    column_mapping: dict[str, str] | None = None,
    batch_size: int = 500,
) -> dict[str, Any]:
    """Validate, deduplicate, and upsert uploaded LLP CSV/XLSX rows in batches."""
    mapped_rows = apply_column_mapping(rows, column_mapping)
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

    seen_llpins: set[str] = set()
    sample_errors: list[dict[str, Any]] = []
    rejected_rows: list[dict[str, Any]] = []

    def _record_rejection(row_idx: int, identifier: str, reason: str, raw_row: dict[str, Any]) -> None:
        import_log.failed_records += 1
        if len(sample_errors) < 25:
            sample_errors.append({"row": row_idx, "llpin": identifier, "reason": reason})
        if len(rejected_rows) < 500:
            rejected_rows.append(
                {
                    "row": row_idx,
                    "identifier": identifier,
                    "reason": reason,
                    "raw": {str(k): ("" if v is None else str(v)) for k, v in raw_row.items()},
                }
            )

    valid_buffer: list[tuple[int, dict[str, Any]]] = []

    def _flush_batch(batch: list[tuple[int, dict[str, Any]]]) -> None:
        if not batch:
            return
        llpin_keys: list[str] = []
        for _, rec in batch:
            llpin_keys.append(rec["llpin"])
            llpin_keys.append(rec["llpin"].replace("-", ""))

        existing_rows = db.session.query(LLP).filter(LLP.llpin.in_(list(set(llpin_keys)))).all()
        existing_map: dict[str, LLP] = {}
        for row in existing_rows:
            existing_map[row.llpin.upper()] = row
            if "-" not in row.llpin and len(row.llpin) == 7:
                existing_map[f"{row.llpin[:3]}-{row.llpin[3:]}"] = row

        now = datetime.now(timezone.utc)
        new_objects: list[LLP] = []
        inserted_in_batch = 0
        updated_in_batch = 0
        skipped_in_batch = 0

        for _, rec in batch:
            existing = existing_map.get(rec["llpin"])
            if existing is not None:
                if _upsert_non_destructive_llp(existing, rec, source.id, now):
                    updated_in_batch += 1
                else:
                    skipped_in_batch += 1
            else:
                new_llp = LLP(**rec, source_id=source.id, last_verified_at=now)
                new_objects.append(new_llp)
                existing_map[rec["llpin"]] = new_llp
                inserted_in_batch += 1

        if new_objects:
            db.session.add_all(new_objects)

        try:
            db.session.commit()
            import_log.inserted_records += inserted_in_batch
            import_log.updated_records += updated_in_batch
            import_log.skipped_records += skipped_in_batch
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
            # Row-by-row fallback so one malformed DB row never aborts valid neighbors
            for row_idx, rec in batch:
                try:
                    with db.session.begin_nested():
                        existing = (
                            db.session.query(LLP)
                            .filter(LLP.llpin.in_([rec["llpin"], rec["llpin"].replace("-", "")]))
                            .first()
                        )
                        if existing is not None:
                            if _upsert_non_destructive_llp(existing, rec, source.id, now):
                                import_log.updated_records += 1
                            else:
                                import_log.skipped_records += 1
                        else:
                            db.session.add(LLP(**rec, source_id=source.id, last_verified_at=now))
                            import_log.inserted_records += 1
                except SQLAlchemyError as exc:
                    _record_rejection(row_idx, rec["llpin"], f"Database error: {type(exc).__name__}", rec.get("raw_source_data") or {})
            db.session.commit()

    for idx, raw_row in enumerate(mapped_rows, start=1):
        normalized, err = normalize_llp_record(raw_row)
        if err or normalized is None:
            raw_id = str(_get_field(raw_row, "llpin", "llp_identification_number", "llp_no") or "").strip()
            _record_rejection(idx, raw_id, err or "Invalid LLP record", raw_row)
            continue

        llpin = normalized["llpin"]
        if llpin in seen_llpins:
            import_log.skipped_records += 1
            continue

        seen_llpins.add(llpin)
        valid_buffer.append((idx, normalized))
        if len(valid_buffer) >= batch_size:
            _flush_batch(valid_buffer)
            valid_buffer = []

    if valid_buffer:
        _flush_batch(valid_buffer)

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
