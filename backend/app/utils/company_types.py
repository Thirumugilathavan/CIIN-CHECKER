"""Centralized MCA CIN company category / sub-classification mappings (positions 13-15).

Loads authoritative mappings from the synchronized validation_rules.json specification.
Important policy:
- Verified mappings cover well-documented MCA category codes.
- Structurally valid 3-letter codes not present here must NOT be rejected as invalid CINs;
  they are reported as structurally valid with an unmapped/unknown company type notice.
"""

from dataclasses import dataclass
import json
from pathlib import Path


@dataclass(frozen=True)
class CompanyTypeInfo:
    code: str
    description: str
    category_group: str
    note: str | None = None


_RULES_PATH = Path(__file__).with_name("validation_rules.json")
with _RULES_PATH.open("r", encoding="utf-8") as _rules_file:
    _RAW_COMPANY_TYPES = json.load(_rules_file)["cin"]["company_types"]

COMPANY_TYPES: dict[str, CompanyTypeInfo] = {
    code: CompanyTypeInfo(
        code=code,
        description=info["description"],
        category_group=info["category_group"],
        note=info.get("note"),
    )
    for code, info in _RAW_COMPANY_TYPES.items()
}


def get_company_type_info(code: str) -> CompanyTypeInfo | None:
    """Look up a verified 3-letter MCA company classification code."""
    return COMPANY_TYPES.get(code.upper())
