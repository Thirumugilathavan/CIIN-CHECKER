"""CSV and XLSX file parsing, preview, and column-mapping utilities."""

from __future__ import annotations

import csv
import io
import re
from typing import Any

from openpyxl import load_workbook

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
DEFAULT_MAX_UPLOAD_ROWS = 100000

COMPANY_TARGET_FIELDS: list[dict[str, Any]] = [
    {"key": "cin", "label": "CIN (Required)", "required": True, "aliases": ["cin", "corporate_identification_number"]},
    {"key": "company_name", "label": "Company Name (Required)", "required": True, "aliases": ["companyname", "company_name", "name"]},
    {"key": "company_status", "label": "Company Status", "required": False, "aliases": ["companystatus", "company_status", "status"]},
    {"key": "listing_status", "label": "Listing Status", "required": False, "aliases": ["listingstatus", "listing_status"]},
    {"key": "company_class", "label": "Company Class", "required": False, "aliases": ["companyclass", "company_class", "class"]},
    {"key": "company_category", "label": "Company Category", "required": False, "aliases": ["companycategory", "company_category", "category"]},
    {"key": "company_subcategory", "label": "Company Subcategory", "required": False, "aliases": ["companysubcategory", "company_subcategory", "subcategory"]},
    {"key": "incorporation_date", "label": "Registration / Incorporation Date", "required": False, "aliases": ["companyregistrationdate_date", "incorporation_date", "registration_date", "date_of_incorporation"]},
    {"key": "registered_state", "label": "Registered State", "required": False, "aliases": ["companystatecode", "registered_state", "company_state", "state", "state_name"]},
    {"key": "roc_code", "label": "ROC Code", "required": False, "aliases": ["companyroccode", "roc_code", "company_roc", "roc"]},
    {"key": "authorized_capital", "label": "Authorized Capital", "required": False, "aliases": ["authorizedcapital", "authorized_capital"]},
    {"key": "paid_up_capital", "label": "Paid-up Capital", "required": False, "aliases": ["paidupcapital", "paid_up_capital"]},
    {"key": "nic_code", "label": "NIC Code", "required": False, "aliases": ["nic_code", "nic"]},
    {"key": "industrial_classification", "label": "Industrial Classification", "required": False, "aliases": ["companyindustrialclassification", "industrial_classification"]},
    {"key": "registered_office_address", "label": "Registered Office Address", "required": False, "aliases": ["registered_office_address", "company_address", "address"]},
]

LLP_TARGET_FIELDS: list[dict[str, Any]] = [
    {"key": "llpin", "label": "LLPIN (Required)", "required": True, "aliases": ["llpin", "llp_identification_number", "llp_no", "llp_number", "cin_llpin"]},
    {"key": "llp_name", "label": "LLP Name (Required)", "required": True, "aliases": ["llp_name", "llpname", "name", "entity_name", "company_name"]},
    {"key": "incorporation_date", "label": "Registration / Incorporation Date", "required": False, "aliases": ["company_registration_date", "incorporation_date", "date_of_incorporation", "registration_date", "llp_incorporation_date"]},
    {"key": "roc_code", "label": "Company / LLP ROC", "required": False, "aliases": ["company_roc", "roc_code", "roc", "roc_location", "companyroccode"]},
    {"key": "registered_state", "label": "State", "required": False, "aliases": ["company_state", "registered_state", "state", "llp_state"]},
    {"key": "district", "label": "District", "required": False, "aliases": ["company_district", "district"]},
    {"key": "llp_status", "label": "LLP Status", "required": False, "aliases": ["company_status", "llp_status", "status", "llpstatus"]},
    {"key": "industrial_activity", "label": "Industrial Classification", "required": False, "aliases": ["company_industrial_classification", "industrial_activity", "main_division_of_business_activity", "industrial_classification", "business_activity"]},
    {"key": "registered_office_address", "label": "Registered Address", "required": False, "aliases": ["company_address", "registered_office_address", "address", "office_address"]},
    {"key": "obligation_of_contribution", "label": "Obligation of Contribution", "required": False, "aliases": ["obligation_of_contribution", "total_obligation_of_contribution", "contribution"]},
    {"key": "number_of_partners", "label": "Number of Partners", "required": False, "aliases": ["number_of_partners", "partners", "total_partners"]},
    {"key": "number_of_designated_partners", "label": "Designated Partners", "required": False, "aliases": ["number_of_designated_partners", "designated_partners"]},
]


class FileParseError(Exception):
    """Raised when an uploaded CSV/XLSX dataset cannot be parsed safely."""


def normalize_header(header: object) -> str:
    """Normalize spreadsheet column names for resilient header matching (collapses extra spaces)."""
    text = str(header or "").strip().lower()
    text = re.sub(r"[\s_\-/]+", "_", text)
    text = re.sub(r"[^a-z0-9_]", "", text)
    return text.strip("_")


def detect_auto_mapping(headers: list[str], dataset_kind: str = "llp") -> dict[str, str]:
    """Match source file headers automatically to target model fields."""
    fields = LLP_TARGET_FIELDS if dataset_kind == "llp" else COMPANY_TARGET_FIELDS
    norm_to_orig: dict[str, str] = {}
    for hdr in headers:
        norm = normalize_header(hdr)
        if norm and norm not in norm_to_orig:
            norm_to_orig[norm] = hdr

    mapping: dict[str, str] = {}
    for field in fields:
        for alias in field["aliases"]:
            if alias in norm_to_orig:
                mapping[field["key"]] = norm_to_orig[alias]
                break
    return mapping


def apply_column_mapping(
    rows: list[dict[str, Any]],
    column_mapping: dict[str, str] | None,
) -> list[dict[str, Any]]:
    """Apply optional manual/auto column mapping onto normalized row dictionaries."""
    if not column_mapping:
        return rows

    norm_mapping = {
        target: normalize_header(source_hdr)
        for target, source_hdr in column_mapping.items()
        if target and source_hdr
    }
    if not norm_mapping:
        return rows

    mapped_rows: list[dict[str, Any]] = []
    for row in rows:
        merged = dict(row)
        for target_key, source_norm in norm_mapping.items():
            if source_norm in row:
                merged[target_key] = row[source_norm]
        mapped_rows.append(merged)
    return mapped_rows


def _validate_file_and_read_bytes(file_storage, max_bytes: int) -> tuple[str, str, bytes]:
    filename = (file_storage.filename or "").strip()
    if not filename:
        raise FileParseError("No file was uploaded.")

    lower_name = filename.lower()
    ext = ".csv" if lower_name.endswith(".csv") else (".xlsx" if lower_name.endswith(".xlsx") else "")
    if ext not in ALLOWED_EXTENSIONS:
        raise FileParseError("Unsupported file format. Only .csv and .xlsx files are allowed.")

    raw_bytes = file_storage.read()
    if not raw_bytes:
        raise FileParseError("Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        max_mb = round(max_bytes / (1024 * 1024), 1)
        raise FileParseError(f"Uploaded file exceeds maximum allowed size ({max_mb} MB).")

    import_type = "CSV" if ext == ".csv" else "XLSX"
    return filename, import_type, raw_bytes


def parse_uploaded_dataset(
    file_storage,
    max_bytes: int,
    max_rows: int = DEFAULT_MAX_UPLOAD_ROWS,
) -> tuple[str, str, list[dict[str, Any]]]:
    """Validate file extension/size and parse rows into normalized dict records."""
    filename, import_type, raw_bytes = _validate_file_and_read_bytes(file_storage, max_bytes)
    if import_type == "CSV":
        _, rows = _parse_csv_bytes(raw_bytes, max_rows=max_rows)
        return filename, import_type, rows
    _, rows = _parse_xlsx_bytes(raw_bytes, max_rows=max_rows)
    return filename, import_type, rows


def preview_uploaded_dataset(
    file_storage,
    max_bytes: int,
    dataset_kind: str = "llp",
    sample_limit: int = 8,
    max_rows: int = DEFAULT_MAX_UPLOAD_ROWS,
) -> dict[str, Any]:
    """Inspect headers, sample rows, total row count, and auto-detected column mapping."""
    filename, import_type, raw_bytes = _validate_file_and_read_bytes(file_storage, max_bytes)
    if import_type == "CSV":
        raw_headers, rows = _parse_csv_bytes(raw_bytes, max_rows=max_rows, keep_raw_keys=True)
    else:
        raw_headers, rows = _parse_xlsx_bytes(raw_bytes, max_rows=max_rows, keep_raw_keys=True)

    auto_mapping = detect_auto_mapping(raw_headers, dataset_kind=dataset_kind)
    target_fields = [
        {"key": f["key"], "label": f["label"], "required": f["required"]}
        for f in (LLP_TARGET_FIELDS if dataset_kind == "llp" else COMPANY_TARGET_FIELDS)
    ]
    sample_rows = [
        {str(k): ("" if v is None else str(v)) for k, v in row.items()}
        for row in rows[:sample_limit]
    ]

    return {
        "filename": filename,
        "import_type": import_type,
        "file_size_bytes": len(raw_bytes),
        "total_rows": len(rows),
        "headers": raw_headers,
        "sample_rows": sample_rows,
        "auto_mapping": auto_mapping,
        "target_fields": target_fields,
    }


def _decode_csv_text(raw_bytes: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise FileParseError("Unable to decode CSV file text encoding.")


def _parse_csv_bytes(
    raw_bytes: bytes,
    *,
    max_rows: int = DEFAULT_MAX_UPLOAD_ROWS,
    keep_raw_keys: bool = False,
) -> tuple[list[str], list[dict[str, Any]]]:
    text = _decode_csv_text(raw_bytes)
    stream = io.StringIO(text)
    reader = csv.DictReader(stream)
    if not reader.fieldnames:
        raise FileParseError("CSV file is missing a header row.")

    raw_headers = [str(h) for h in reader.fieldnames if h is not None]
    rows: list[dict[str, Any]] = []
    for idx, raw_row in enumerate(reader, start=1):
        if idx > max_rows:
            raise FileParseError(f"Upload exceeds maximum {max_rows} rows per file import.")
        if keep_raw_keys:
            row_dict = {str(k): v for k, v in raw_row.items() if k is not None}
        else:
            row_dict = {normalize_header(k): v for k, v in raw_row.items() if k is not None}
        if any(str(val or "").strip() for val in row_dict.values()):
            rows.append(row_dict)

    if not rows:
        raise FileParseError("CSV file contains headers but no data rows.")
    return raw_headers, rows


def _parse_xlsx_bytes(
    raw_bytes: bytes,
    *,
    max_rows: int = DEFAULT_MAX_UPLOAD_ROWS,
    keep_raw_keys: bool = False,
) -> tuple[list[str], list[dict[str, Any]]]:
    try:
        wb = load_workbook(filename=io.BytesIO(raw_bytes), read_only=True, data_only=True)
    except Exception as exc:
        raise FileParseError("Unable to read XLSX workbook; file may be corrupted.") from exc

    try:
        ws = wb.active
        if ws is None:
            raise FileParseError("XLSX workbook contains no worksheets.")

        row_iter = ws.iter_rows(values_only=True)
        try:
            raw_headers_tuple = next(row_iter)
        except StopIteration as exc:
            raise FileParseError("XLSX worksheet is empty.") from exc

        raw_headers = [str(h or "").strip() for h in raw_headers_tuple if h is not None and str(h).strip()]
        headers = [str(h or "").strip() if keep_raw_keys else normalize_header(h) for h in raw_headers_tuple]
        if not any(headers):
            raise FileParseError("XLSX worksheet header row is empty.")

        rows: list[dict[str, Any]] = []
        for idx, raw_vals in enumerate(row_iter, start=1):
            if idx > max_rows:
                raise FileParseError(f"Upload exceeds maximum {max_rows} rows per file import.")
            row_dict = {
                headers[col_idx]: raw_vals[col_idx] if col_idx < len(raw_vals) else None
                for col_idx in range(len(headers))
                if headers[col_idx]
            }
            if any(str(val or "").strip() for val in row_dict.values()):
                rows.append(row_dict)

        if not rows:
            raise FileParseError("XLSX worksheet contains headers but no data rows.")
        return raw_headers, rows
    finally:
        wb.close()
