"""CSV and XLSX file parsing utilities for manual company and LLP dataset uploads."""

from __future__ import annotations

import csv
import io
import re
from typing import Any

from openpyxl import load_workbook

ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
MAX_UPLOAD_ROWS = 5000


class FileParseError(Exception):
    """Raised when an uploaded CSV/XLSX dataset cannot be parsed safely."""


def normalize_header(header: object) -> str:
    """Normalize spreadsheet column names for resilient header matching."""
    text = str(header or "").strip().lower()
    text = re.sub(r"[\s_\-/]+", "_", text)
    text = re.sub(r"[^a-z0-9_]", "", text)
    return text.strip("_")


def parse_uploaded_dataset(file_storage, max_bytes: int) -> tuple[str, str, list[dict[str, Any]]]:
    """Validate file extension/size and parse rows into normalized dict records.

    Returns: (filename, import_type, rows)
    """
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
        raise FileParseError(
            f"Uploaded file exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MB)."
        )

    if ext == ".csv":
        return filename, "CSV", _parse_csv_bytes(raw_bytes)
    return filename, "XLSX", _parse_xlsx_bytes(raw_bytes)


def _decode_csv_text(raw_bytes: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise FileParseError("Unable to decode CSV file text encoding.")


def _parse_csv_bytes(raw_bytes: bytes) -> list[dict[str, Any]]:
    text = _decode_csv_text(raw_bytes)
    stream = io.StringIO(text)
    reader = csv.DictReader(stream)
    if not reader.fieldnames:
        raise FileParseError("CSV file is missing a header row.")

    rows: list[dict[str, Any]] = []
    for idx, raw_row in enumerate(reader, start=1):
        if idx > MAX_UPLOAD_ROWS:
            raise FileParseError(
                f"Upload exceeds maximum {MAX_UPLOAD_ROWS} rows per file import."
            )
        normalized_row = {
            normalize_header(k): v for k, v in raw_row.items() if k is not None
        }
        if any(str(val or "").strip() for val in normalized_row.values()):
            rows.append(normalized_row)

    if not rows:
        raise FileParseError("CSV file contains headers but no data rows.")
    return rows


def _parse_xlsx_bytes(raw_bytes: bytes) -> list[dict[str, Any]]:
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
            raw_headers = next(row_iter)
        except StopIteration as exc:
            raise FileParseError("XLSX worksheet is empty.") from exc

        headers = [normalize_header(h) for h in raw_headers]
        if not any(headers):
            raise FileParseError("XLSX worksheet header row is empty.")

        rows: list[dict[str, Any]] = []
        for idx, raw_vals in enumerate(row_iter, start=1):
            if idx > MAX_UPLOAD_ROWS:
                raise FileParseError(
                    f"Upload exceeds maximum {MAX_UPLOAD_ROWS} rows per file import."
                )
            row_dict = {
                headers[col_idx]: raw_vals[col_idx] if col_idx < len(raw_vals) else None
                for col_idx in range(len(headers))
                if headers[col_idx]
            }
            if any(str(val or "").strip() for val in row_dict.values()):
                rows.append(row_dict)

        if not rows:
            raise FileParseError("XLSX worksheet contains headers but no data rows.")
        return rows
    finally:
        wb.close()
