"""LLPIN (Limited Liability Partnership Identification Number) validator.

Verified Specification & Uncertainty Policy:
- Authoritative MCA domestic LLPIN presentation format (under the LLP Act, 2008):
  3 uppercase alphabetic letters + hyphen ('-') + 4 numeric digits (canonical display: 'AAA-1234').
- Official MCA portals/certificates present the hyphenated form (8 chars including hyphen,
  commonly referred to as a 7-character alphanumeric identifier). Some spreadsheet/bulk exports
  omit the hyphen ('AAA1234').
- Normalization trims outer whitespace, uppercases letters, and normalizes an optional single
  hyphen/dash/space separator between the 3-letter prefix and 4-digit suffix into canonical 'AAA-1234'.
- Unlike CIN, an LLPIN is sequential and does NOT encode listing status, state, year,
  or company category. No CIN-like attributes are inferred from an LLPIN.
- Foreign LLPs receive an FLLPIN; because full official FLLPIN pattern boundaries are not
  uniformly documented offline, this validator documents that limitation and avoids fabricating
  unverified FLLPIN rules.
"""

import re

LLPIN_CANONICAL_RE = re.compile(r"^([A-Z]{3})-([0-9]{4})$")
LLPIN_OPTIONAL_SEP_RE = re.compile(r"^([A-Z]{3})[\s\-–—]?([0-9]{4})$")


def _issue(
    code: str,
    field: str,
    reason: str,
    remediation: str,
    position: str | None = None,
) -> dict:
    return {
        "code": code,
        "field": field,
        "position": position,
        "reason": reason,
        "remediation": remediation,
    }


def validate_llpin(raw_input: str) -> dict:
    """Validate and normalize a candidate MCA Limited Liability Partnership Identification Number (LLPIN)."""
    trimmed = raw_input.strip()
    upper = trimmed.upper()
    errors: list[dict] = []
    warnings: list[dict] = []
    notes: list[str] = []

    if raw_input != trimmed:
        notes.append("Surrounding whitespace was trimmed during normalization.")
    if trimmed != upper:
        notes.append("Alphabetic characters were normalized to uppercase.")

    if not upper:
        errors.append(
            _issue(
                "LLPIN_EMPTY",
                "LLPIN",
                "Input is empty.",
                "Enter an LLPIN in the canonical MCA format AAA-1234 (3 letters, hyphen, 4 digits).",
            )
        )
        return {
            "original_input": raw_input,
            "normalized_identifier": upper,
            "identifier_type": "LLPIN",
            "format_valid": False,
            "validation_status": "INVALID_FORMAT",
            "errors": errors,
            "warnings": warnings,
            "notes": notes,
            "decoded": None,
        }

    # Check canonical format first
    canonical_match = LLPIN_CANONICAL_RE.fullmatch(upper)
    if canonical_match:
        prefix, suffix = canonical_match.groups()
        normalized = f"{prefix}-{suffix}"
        return {
            "original_input": raw_input,
            "normalized_identifier": normalized,
            "identifier_type": "LLPIN",
            "format_valid": True,
            "validation_status": "VALID_FORMAT",
            "errors": errors,
            "warnings": warnings,
            "notes": notes,
            "decoded": {
                "prefix": prefix,
                "numeric_suffix": suffix,
                "canonical_format": normalized,
                "compact_format": f"{prefix}{suffix}",
                "note": (
                    "LLPIN is a sequential MCA identifier; listing status, state, "
                    "incorporation year, and company type are not encoded."
                ),
            },
        }

    # Check optional presentation separator (missing hyphen, space, or Unicode dash)
    optional_match = LLPIN_OPTIONAL_SEP_RE.fullmatch(upper)
    if optional_match:
        prefix, suffix = optional_match.groups()
        normalized = f"{prefix}-{suffix}"
        warnings.append(
            _issue(
                "LLPIN_SEPARATOR_NORMALIZED",
                "Presentation Separator",
                "Input omitted or varied the standard MCA hyphen separator.",
                f"Normalized to standard MCA presentation format '{normalized}'.",
                position="Position 4",
            )
        )
        return {
            "original_input": raw_input,
            "normalized_identifier": normalized,
            "identifier_type": "LLPIN",
            "format_valid": True,
            "validation_status": "VALID_FORMAT",
            "errors": errors,
            "warnings": warnings,
            "notes": notes,
            "decoded": {
                "prefix": prefix,
                "numeric_suffix": suffix,
                "canonical_format": normalized,
                "compact_format": f"{prefix}{suffix}",
                "note": (
                    "LLPIN is a sequential MCA identifier; listing status, state, "
                    "incorporation year, and company type are not encoded."
                ),
            },
        }

    # Detailed diagnostic breakdown for malformed LLPIN inputs
    compact = re.sub(r"[\s\-–—]+", "", upper)

    if re.search(r"[\-–—]{2,}", upper) or upper.startswith(("-", "–", "—")) or upper.endswith(("-", "–", "—")):
        errors.append(
            _issue(
                "LLPIN_MALFORMED_SEPARATOR",
                "Presentation Separator",
                "Unexpected or repeated hyphen placement in LLPIN.",
                "Use at most one hyphen strictly between the 3-letter prefix and 4-digit suffix (e.g., AAA-1234).",
            )
        )

    if not compact.isascii() or not compact.isalnum():
        errors.append(
            _issue(
                "LLPIN_INVALID_CHARACTERS",
                "Characters",
                "LLPIN must contain only ASCII letters (A-Z), digits (0-9), and an optional hyphen.",
                "Remove special punctuation or non-ASCII characters.",
            )
        )

    if len(compact) != 7:
        errors.append(
            _issue(
                "LLPIN_INVALID_LENGTH",
                "Length",
                f"LLPIN must contain 7 alphanumeric characters (3 letters + 4 digits); found {len(compact)}.",
                "Provide 3 letters followed by 4 digits in format AAA-1234.",
            )
        )
    else:
        prefix_part = compact[:3]
        suffix_part = compact[3:]
        if not re.fullmatch(r"[A-Z]{3}", prefix_part):
            errors.append(
                _issue(
                    "LLPIN_INVALID_PREFIX",
                    "LLPIN Prefix",
                    f"LLPIN prefix '{prefix_part}' at positions 1-3 must contain 3 alphabetic letters (A-Z).",
                    "Replace digits or symbols in the first 3 positions with letters.",
                    position="Positions 1-3",
                )
            )
        if not re.fullmatch(r"[0-9]{4}", suffix_part):
            errors.append(
                _issue(
                    "LLPIN_INVALID_SUFFIX",
                    "LLPIN Suffix",
                    f"LLPIN numeric suffix '{suffix_part}' must contain 4 digits (0-9).",
                    "Replace letters or symbols in the 4-digit suffix with digits.",
                    position="Last 4 digits",
                )
            )

    if not errors:
        errors.append(
            _issue(
                "LLPIN_INVALID_FORMAT",
                "LLPIN",
                "Identifier does not match the verified MCA domestic LLPIN structure (AAA-1234).",
                "Format the LLPIN as 3 uppercase letters, a hyphen, and 4 digits (e.g., AAA-1234).",
            )
        )

    return {
        "original_input": raw_input,
        "normalized_identifier": upper,
        "identifier_type": "LLPIN",
        "format_valid": False,
        "validation_status": "INVALID_FORMAT",
        "errors": errors,
        "warnings": warnings,
        "notes": notes,
        "decoded": None,
    }
