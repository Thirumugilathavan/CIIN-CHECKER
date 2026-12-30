"""Central identifier detection and validation orchestration service.

Detects whether an input string is a CIN candidate, LLPIN candidate, or unknown identifier,
dispatches to the dedicated validator, and shapes consistent structured results without
inventing database or registry facts.
"""

import re

from app.services.cin_validator import validate_cin
from app.services.llpin_validator import validate_llpin


def detect_identifier_type(raw_input: str) -> str:
    """Classify input conservatively into 'CIN', 'LLPIN', or 'UNKNOWN'."""
    if not isinstance(raw_input, str):
        return "UNKNOWN"

    cleaned = raw_input.strip().upper()
    if not cleaned:
        return "UNKNOWN"

    # Explicit separator pattern typical of LLPIN (e.g., AAA-1234, AA-1234, AAA-123, AAA--1234)
    if re.fullmatch(r"[A-Z0-9]{1,5}[\s\-–—]+[A-Z0-9\-–—]{1,7}", cleaned) and len(cleaned) <= 13:
        return "LLPIN"

    # Compact unhyphenated LLPIN or closely shaped short 2-3 letter + digit sequence (6-8 chars)
    if re.fullmatch(r"[A-Z]{2,3}[0-9]{3,5}", cleaned):
        return "LLPIN"

    # Standard 21-char CIN or clear CIN-shaped string (length >= 15 or starts with [L/U/A-Z] + 4+ digits)
    compact = re.sub(r"\s+", "", cleaned)
    if len(compact) == 21 or (len(compact) >= 15 and compact.isalnum()):
        return "CIN"
    if re.fullmatch(r"[A-Z][0-9]{4,}[A-Z0-9]*", compact) and len(compact) >= 11:
        return "CIN"

    return "UNKNOWN"


def validate_single_identifier(raw_input: object) -> dict:
    """Normalize, detect type, and validate a single identifier safely."""
    if not isinstance(raw_input, str):
        return {
            "original_input": str(raw_input) if raw_input is not None else "",
            "normalized_identifier": "",
            "identifier_type": "UNKNOWN",
            "format_valid": False,
            "validation_status": "UNKNOWN_IDENTIFIER",
            "errors": [
                {
                    "code": "INVALID_INPUT_TYPE",
                    "field": "Identifier",
                    "position": None,
                    "reason": "Identifier must be a text string.",
                    "remediation": "Submit identifiers as plain text strings (one per line).",
                }
            ],
            "warnings": [],
            "notes": [],
            "decoded": None,
        }

    trimmed = raw_input.strip()
    if not trimmed:
        return {
            "original_input": raw_input,
            "normalized_identifier": "",
            "identifier_type": "UNKNOWN",
            "format_valid": False,
            "validation_status": "UNKNOWN_IDENTIFIER",
            "errors": [
                {
                    "code": "EMPTY_IDENTIFIER",
                    "field": "Identifier",
                    "position": None,
                    "reason": "Identifier is empty.",
                    "remediation": "Provide a 21-character CIN or an LLPIN (e.g., AAA-1234).",
                }
            ],
            "warnings": [],
            "notes": [],
            "decoded": None,
        }

    detected_type = detect_identifier_type(trimmed)
    if detected_type == "CIN":
        return validate_cin(raw_input)
    if detected_type == "LLPIN":
        return validate_llpin(raw_input)

    normalized = trimmed.upper()
    return {
        "original_input": raw_input,
        "normalized_identifier": normalized,
        "identifier_type": "UNKNOWN",
        "format_valid": False,
        "validation_status": "UNKNOWN_IDENTIFIER",
        "errors": [
            {
                "code": "UNKNOWN_IDENTIFIER_FORMAT",
                "field": "Identifier Format",
                "position": None,
                "reason": (
                    f"Input '{normalized}' does not match either a 21-character CIN "
                    "or an MCA domestic LLPIN (AAA-1234)."
                ),
                "remediation": (
                    "Check for missing/extra characters. Expected CIN format: "
                    "[L/U][5 digits][2 letters][4 digits][3 letters][6 digits]; "
                    "expected LLPIN format: [3 letters]-[4 digits]."
                ),
            }
        ],
        "warnings": [],
        "notes": [],
        "decoded": None,
    }
