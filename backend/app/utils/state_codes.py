"""Centralized MCA CIN state and Registrar of Companies (ROC) jurisdiction mappings.

Loads authoritative codes from the synchronized validation_rules.json specification.
References:
- Ministry of Corporate Affairs (MCA) CIN format specification (positions 7-8).
- Preserves verified legacy/historical codes (e.g., OR, UR, DD, TG) alongside current codes.
"""

from dataclasses import dataclass
import json
from pathlib import Path


@dataclass(frozen=True)
class StateCodeInfo:
    code: str
    state_name: str
    roc_jurisdiction: str
    is_legacy: bool = False
    note: str | None = None


_RULES_PATH = Path(__file__).with_name("validation_rules.json")
with _RULES_PATH.open("r", encoding="utf-8") as _rules_file:
    _CIN_RULES = json.load(_rules_file)["cin"]

STATE_CODES: dict[str, StateCodeInfo] = {
    code: StateCodeInfo(
        code=code,
        state_name=info["state_name"],
        roc_jurisdiction=info["roc_jurisdiction"],
        is_legacy=bool(info.get("is_legacy", False)),
        note=info.get("note"),
    )
    for code, info in _CIN_RULES["state_codes"].items()
}

LOOKALIKE_STATE_HINTS: dict[str, str] = dict(_CIN_RULES["lookalike_state_hints"])


def get_state_info(code: str) -> StateCodeInfo | None:
    """Return authoritative metadata for a two-letter MCA state/ROC code."""
    return STATE_CODES.get(code.upper())


def get_state_hint(code: str) -> str | None:
    """Return corrective guidance if a two-letter code is a known non-MCA lookalike."""
    return LOOKALIKE_STATE_HINTS.get(code.upper())
