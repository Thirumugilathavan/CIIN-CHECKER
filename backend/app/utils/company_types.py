"""Centralized MCA CIN company category / sub-classification mappings (positions 13-15).

Important policy:
- Verified mappings cover well-documented MCA category codes.
- Structurally valid 3-letter codes not present here must NOT be rejected as invalid CINs;
  they are reported as structurally valid with an unmapped/unknown company type notice.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class CompanyTypeInfo:
    code: str
    description: str
    category_group: str
    note: str | None = None


COMPANY_TYPES: dict[str, CompanyTypeInfo] = {
    "PLC": CompanyTypeInfo(
        "PLC",
        "Public Limited Company (limited by shares)",
        "Public",
    ),
    "PTC": CompanyTypeInfo(
        "PTC",
        "Private Limited Company (limited by shares)",
        "Private",
    ),
    "OPC": CompanyTypeInfo(
        "OPC",
        "One Person Company",
        "Private (Single-member)",
    ),
    "GOI": CompanyTypeInfo(
        "GOI",
        "Government of India Company (Central Government enterprise)",
        "Government",
    ),
    "SGC": CompanyTypeInfo(
        "SGC",
        "State Government Company",
        "Government",
    ),
    "FTC": CompanyTypeInfo(
        "FTC",
        "Subsidiary of a Foreign Company (incorporated in India as private company)",
        "Foreign Subsidiary",
    ),
    "NPL": CompanyTypeInfo(
        "NPL",
        "Not-for-Profit License Company (Section 8 / former Section 25 company)",
        "Non-Profit",
    ),
    "GAP": CompanyTypeInfo(
        "GAP",
        "General Association Public (public company limited by guarantee)",
        "Guarantee / Association",
    ),
    "GAT": CompanyTypeInfo(
        "GAT",
        "General Association Private (private company limited by guarantee)",
        "Guarantee / Association",
    ),
    "ULL": CompanyTypeInfo(
        "ULL",
        "Public Company with Unlimited Liability",
        "Unlimited Liability",
    ),
    "ULT": CompanyTypeInfo(
        "ULT",
        "Private Company with Unlimited Liability",
        "Unlimited Liability",
    ),
    "FLC": CompanyTypeInfo(
        "FLC",
        "Financial Lease Company (Public) / Foreign-linked public classification",
        "Specialized Public",
        note="Secondary compliance sources vary slightly on FLC wording; verify entity class via MCA master data.",
    ),
}


def get_company_type_info(code: str) -> CompanyTypeInfo | None:
    """Look up a verified 3-letter MCA company classification code."""
    return COMPANY_TYPES.get(code.upper())
