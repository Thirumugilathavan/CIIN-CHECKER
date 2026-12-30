"""CIN (Corporate Identification Number) structural validator and field decoder.

Standard MCA CIN layout (21 characters):
- Position 1: Listing indicator ('L' = Listed, 'U' = Unlisted)
- Positions 2-6: 5-digit National Industrial Classification (NIC) industry code
- Positions 7-8: 2-letter State / ROC jurisdiction code
- Positions 9-12: 4-digit year of incorporation (1850 to current calendar year)
- Positions 13-15: 3-letter company category/type code
- Positions 16-21: 6-digit ROC registration sequence number

Important:
- Structural validity does not prove official registration, active status, or current listing.
- An unmapped 3-letter alphabetic company type code is reported with a warning, not rejected.
"""

from datetime import datetime, timezone
import re

from app.utils.company_types import get_company_type_info
from app.utils.state_codes import get_state_hint, get_state_info

CIN_LENGTH = 21
MIN_INCORPORATION_YEAR = 1850  # Joint Stock Companies Act, 1850 (India)

LISTING_INDICATORS: dict[str, str] = {
    "L": "Listed (encoded in CIN)",
    "U": "Unlisted (encoded in CIN)",
}

# Verified 2-digit MoSPI NIC divisions (noting NIC-2004 vs NIC-2008 shifts where applicable)
NIC_DIVISIONS: dict[str, str] = {
    "01": "Crop and animal production, hunting and related service activities",
    "02": "Forestry and logging",
    "03": "Fishing and aquaculture (NIC-2008)",
    "05": "Mining of coal and lignite (NIC-2008) / Fishing (NIC-2004)",
    "10": "Manufacture of food products (NIC-2008) / Mining of coal & lignite (NIC-2004)",
    "13": "Manufacture of textiles (NIC-2008)",
    "14": "Manufacture of wearing apparel (NIC-2008)",
    "15": "Manufacture of leather (NIC-2008) / Food & beverages (NIC-2004)",
    "17": "Manufacture of textiles (NIC-2004) / Paper and paper products (NIC-2008)",
    "20": "Manufacture of chemicals and chemical products (NIC-2008)",
    "21": "Manufacture of pharmaceuticals, medicinal chemical & botanical products (NIC-2008)",
    "24": "Manufacture of basic metals (NIC-2008) / Chemicals (NIC-2004)",
    "29": "Manufacture of motor vehicles, trailers and semi-trailers (NIC-2008)",
    "35": "Electricity, gas, steam and air conditioning supply (NIC-2008)",
    "41": "Construction of buildings (NIC-2008)",
    "45": "Sale, maintenance and repair of motor vehicles and motorcycles",
    "46": "Wholesale trade, except of motor vehicles and motorcycles (NIC-2008)",
    "47": "Retail trade, except of motor vehicles and motorcycles (NIC-2008)",
    "55": "Accommodation (NIC-2008) / Hotels and restaurants (NIC-2004)",
    "61": "Telecommunications (NIC-2008)",
    "62": "Computer programming, consultancy and related activities (NIC-2008)",
    "63": "Information service activities (NIC-2008)",
    "64": "Financial service activities, except insurance and pension funding (NIC-2008)",
    "65": "Financial intermediation (NIC-2004) / Insurance & pension funding (NIC-2008)",
    "66": "Activities auxiliary to financial service and insurance activities (NIC-2008)",
    "68": "Real estate activities (NIC-2008)",
    "69": "Legal and accounting activities (NIC-2008)",
    "70": "Activities of head offices; management consultancy activities (NIC-2008)",
    "71": "Architectural and engineering activities; technical testing (NIC-2008)",
    "72": "Computer and related activities (NIC-2004) / Scientific R&D (NIC-2008)",
    "73": "Advertising and market research (NIC-2008)",
    "74": "Other business activities (NIC-2004) / Other professional & technical activities (NIC-2008)",
    "85": "Education (NIC-2008)",
    "86": "Human health activities (NIC-2008)",
}

VERIFIED_NIC_SUBCLASSES: dict[str, str] = {
    "17110": "Preparation and spinning of textile fibres (NIC-2004)",
    "62011": "Writing, modifying, testing of computer program for client needs (NIC-2008)",
    "62013": "Providing software support and maintenance (NIC-2008)",
    "62099": "Other information technology and computer service activities n.e.c. (NIC-2008)",
    "72200": "Software publishing, consultancy and supply (NIC-2004)",
    "72900": "Other computer related activities (NIC-2004)",
    "74999": "Other business activities n.e.c. (NIC-2004)",
}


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


def _decode_industry(industry_code: str, year: int | None) -> tuple[str | None, str | None, str | None]:
    division = industry_code[:2]
    division_title = NIC_DIVISIONS.get(division)
    subclass_title = VERIFIED_NIC_SUBCLASSES.get(industry_code)
    note = None

    if division in {"17", "65", "72", "74"}:
        if year is not None and year < 2014:
            note = (
                "Pre-2014 incorporations typically reflect NIC-2004 (or NIC-1998) classifications; "
                "later MCA migrations use NIC-2008."
            )
        else:
            note = (
                "Division meaning differs between NIC-2004 and NIC-2008; exact 5-digit sub-class "
                "depends on the NIC revision recorded in MCA master data."
            )
    elif division_title and not subclass_title:
        note = "2-digit NIC division shown; exact 5-digit sub-class depends on MCA NIC revision."
    elif not division_title:
        note = "5-digit numeric NIC format is valid; offline division label is unavailable."

    return division_title, subclass_title, note


def validate_cin(raw_input: str) -> dict:
    """Validate and decode a candidate Indian Corporate Identification Number (CIN)."""
    normalized = raw_input.strip().upper()
    errors: list[dict] = []
    warnings: list[dict] = []
    notes: list[str] = []

    if raw_input != raw_input.strip():
        notes.append("Surrounding whitespace was trimmed during normalization.")
    if raw_input.strip() != normalized:
        notes.append("Alphabetic characters were normalized to uppercase.")

    if not normalized:
        errors.append(
            _issue(
                "CIN_EMPTY",
                "CIN",
                "Input is empty.",
                "Enter a 21-character CIN such as L17110MH1973PLC019786.",
            )
        )
        return {
            "original_input": raw_input,
            "normalized_identifier": normalized,
            "identifier_type": "CIN",
            "format_valid": False,
            "validation_status": "INVALID_FORMAT",
            "errors": errors,
            "warnings": warnings,
            "notes": notes,
            "decoded": None,
        }

    if re.search(r"\s", normalized):
        errors.append(
            _issue(
                "CIN_INTERNAL_WHITESPACE",
                "CIN",
                "CIN contains internal spaces or whitespace characters.",
                "Remove spaces inside the 21-character CIN.",
            )
        )

    if len(normalized) != CIN_LENGTH:
        errors.append(
            _issue(
                "CIN_INVALID_LENGTH",
                "Length",
                f"CIN must contain exactly 21 characters (found {len(normalized)}).",
                "Verify all 6 CIN segments: [L/U][5 digits][2 letters][4 digits][3 letters][6 digits].",
            )
        )
        return {
            "original_input": raw_input,
            "normalized_identifier": normalized,
            "identifier_type": "CIN",
            "format_valid": False,
            "validation_status": "INVALID_FORMAT",
            "errors": errors,
            "warnings": warnings,
            "notes": notes,
            "decoded": None,
        }

    if not normalized.isascii() or not normalized.isalnum():
        errors.append(
            _issue(
                "CIN_INVALID_CHARACTERS",
                "Characters",
                "CIN must contain only ASCII letters (A-Z) and digits (0-9).",
                "Remove hyphens, punctuation, or non-ASCII characters.",
            )
        )

    listing_char = normalized[0]
    industry_code = normalized[1:6]
    state_code = normalized[6:8]
    year_str = normalized[8:12]
    company_type_code = normalized[12:15]
    registration_number = normalized[15:21]

    # 1. Listing indicator (Position 1)
    if listing_char not in LISTING_INDICATORS:
        errors.append(
            _issue(
                "CIN_INVALID_LISTING_INDICATOR",
                "Listing Indicator",
                f"Invalid listing indicator '{listing_char}' at position 1.",
                "Use 'L' for Listed or 'U' for Unlisted.",
                position="Position 1",
            )
        )

    # 2. Industry code (Positions 2-6)
    if not re.fullmatch(r"[0-9]{5}", industry_code):
        errors.append(
            _issue(
                "CIN_INVALID_INDUSTRY_CODE",
                "Industry Code",
                f"Industry code '{industry_code}' at positions 2-6 must contain 5 digits.",
                "Replace positions 2-6 with a 5-digit numeric NIC code (00000-99999).",
                position="Positions 2-6",
            )
        )

    # 3. State / ROC code (Positions 7-8)
    state_info = None
    if not re.fullmatch(r"[A-Z]{2}", state_code):
        errors.append(
            _issue(
                "CIN_INVALID_STATE_FORMAT",
                "State/ROC Code",
                f"State/ROC code '{state_code}' at positions 7-8 must contain 2 alphabetic letters.",
                "Use a valid 2-letter MCA state/ROC code such as MH, DL, KA, TN, or GJ.",
                position="Positions 7-8",
            )
        )
    else:
        state_info = get_state_info(state_code)
        if state_info is None:
            hint = get_state_hint(state_code)
            remediation = (
                f"{hint} Verify the 2-letter MCA state/ROC jurisdiction code."
                if hint
                else "Use a recognized Indian state or Union Territory ROC code (e.g., MH, DL, KA, TN, TS)."
            )
            errors.append(
                _issue(
                    "CIN_UNRECOGNIZED_STATE_CODE",
                    "State/ROC Code",
                    f"State/ROC code '{state_code}' at positions 7-8 is not recognized.",
                    remediation,
                    position="Positions 7-8",
                )
            )
        elif state_info.is_legacy and state_info.note:
            notes.append(state_info.note)

    # 4. Incorporation year (Positions 9-12)
    current_year = datetime.now(timezone.utc).year
    parsed_year: int | None = None
    year_era_note: str | None = None
    if not re.fullmatch(r"[0-9]{4}", year_str):
        errors.append(
            _issue(
                "CIN_NON_NUMERIC_YEAR",
                "Incorporation Year",
                f"Incorporation year '{year_str}' at positions 9-12 is not numeric.",
                "Provide a 4-digit calendar year between 1850 and the current year.",
                position="Positions 9-12",
            )
        )
    else:
        parsed_year = int(year_str)
        if parsed_year < MIN_INCORPORATION_YEAR or parsed_year > current_year:
            errors.append(
                _issue(
                    "CIN_OUT_OF_RANGE_YEAR",
                    "Incorporation Year",
                    f"Incorporation year {parsed_year} at positions 9-12 is outside plausible bounds ({MIN_INCORPORATION_YEAR}-{current_year}).",
                    f"Enter a valid incorporation year between {MIN_INCORPORATION_YEAR} and {current_year}.",
                    position="Positions 9-12",
                )
            )
            parsed_year = None
        elif parsed_year < 1956:
            year_era_note = "Pre-1956 incorporation (registered under earlier Indian Companies Acts)."
            notes.append(year_era_note)

    # 5. Company category / type code (Positions 13-15)
    company_type_info = None
    company_type_recognized = False
    if not re.fullmatch(r"[A-Z]{3}", company_type_code):
        errors.append(
            _issue(
                "CIN_INVALID_COMPANY_TYPE_FORMAT",
                "Company Type Code",
                f"Company type code '{company_type_code}' at positions 13-15 must contain 3 uppercase letters.",
                "Use a 3-letter MCA category code such as PTC, PLC, OPC, NPL, GOI, or SGC.",
                position="Positions 13-15",
            )
        )
    else:
        company_type_info = get_company_type_info(company_type_code)
        if company_type_info is not None:
            company_type_recognized = True
            if company_type_info.note:
                warnings.append(
                    _issue(
                        "CIN_AMBIGUOUS_COMPANY_TYPE_NOTE",
                        "Company Type Code",
                        company_type_info.note,
                        "Confirm exact company sub-category on the official MCA portal.",
                        position="Positions 13-15",
                    )
                )
        else:
            warnings.append(
                _issue(
                    "CIN_UNMAPPED_COMPANY_TYPE",
                    "Company Type Code",
                    (
                        f"Company type code '{company_type_code}' at positions 13-15 matches the 3-letter "
                        "structural pattern, but is not in the maintained MCA category mapping."
                    ),
                    "Confirm whether this is a rare/new MCA classification via official MCA Master Data.",
                    position="Positions 13-15",
                )
            )

    # 6. Registration number (Positions 16-21)
    if not re.fullmatch(r"[0-9]{6}", registration_number):
        errors.append(
            _issue(
                "CIN_INVALID_REGISTRATION_NUMBER",
                "Registration Number",
                f"Registration number '{registration_number}' at positions 16-21 must contain 6 digits.",
                "Ensure positions 16-21 are zero-padded 6-digit numbers (000001-999999).",
                position="Positions 16-21",
            )
        )
    elif registration_number == "000000":
        warnings.append(
            _issue(
                "CIN_ZERO_REGISTRATION_NUMBER",
                "Registration Number",
                "Registration sequence '000000' is structurally numeric, though live ROC sequences typically start at 000001.",
                "Verify the 6-digit ROC sequence number if checking a live company.",
                position="Positions 16-21",
            )
        )

    format_valid = len(errors) == 0
    division_title, subclass_title, nic_note = (
        _decode_industry(industry_code, parsed_year)
        if re.fullmatch(r"[0-9]{5}", industry_code)
        else (None, None, None)
    )

    decoded = None
    if format_valid:
        decoded = {
            "listing_indicator": listing_char,
            "listing_status_label": LISTING_INDICATORS.get(listing_char, "Unknown"),
            "industry_code": industry_code,
            "industry_division_code": industry_code[:2],
            "industry_division_title": division_title,
            "industry_subclass_title": subclass_title,
            "industry_revision_note": nic_note,
            "state_code": state_code,
            "state_name": state_info.state_name if state_info else None,
            "roc_jurisdiction": state_info.roc_jurisdiction if state_info else None,
            "state_is_legacy": state_info.is_legacy if state_info else False,
            "incorporation_year": parsed_year,
            "incorporation_year_era_note": year_era_note,
            "company_type_code": company_type_code,
            "company_type_description": (
                company_type_info.description if company_type_info else "Unknown / unmapped company type code"
            ),
            "company_type_category_group": (
                company_type_info.category_group if company_type_info else None
            ),
            "company_type_recognized": company_type_recognized,
            "registration_number": registration_number,
        }

    return {
        "original_input": raw_input,
        "normalized_identifier": normalized,
        "identifier_type": "CIN",
        "format_valid": format_valid,
        "validation_status": "VALID_FORMAT" if format_valid else "INVALID_FORMAT",
        "errors": errors,
        "warnings": warnings,
        "notes": notes,
        "decoded": decoded,
    }
