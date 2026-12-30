"""Centralized MCA CIN state and Registrar of Companies (ROC) jurisdiction mappings.

References:
- Ministry of Corporate Affairs (MCA) CIN format specification (positions 7-8).
- Preserves verified legacy/historical codes (e.g., OR, UR, DD, TG) alongside current codes.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class StateCodeInfo:
    code: str
    state_name: str
    roc_jurisdiction: str
    is_legacy: bool = False
    note: str | None = None


STATE_CODES: dict[str, StateCodeInfo] = {
    "AN": StateCodeInfo("AN", "Andaman and Nicobar Islands", "Union Territory (ROC Chennai / Port Blair)"),
    "AP": StateCodeInfo("AP", "Andhra Pradesh", "ROC Vijayawada / Hyderabad"),
    "AR": StateCodeInfo("AR", "Arunachal Pradesh", "ROC Guwahati / Shillong"),
    "AS": StateCodeInfo("AS", "Assam", "ROC Guwahati"),
    "BR": StateCodeInfo("BR", "Bihar", "ROC Patna"),
    "CH": StateCodeInfo("CH", "Chandigarh", "ROC Chandigarh"),
    "CT": StateCodeInfo("CT", "Chhattisgarh", "ROC Bilaspur"),
    "DD": StateCodeInfo(
        "DD",
        "Daman and Diu",
        "ROC Ahmedabad (Merged UT: Dadra & Nagar Haveli and Daman & Diu)",
        is_legacy=True,
        note="Legacy UT code retained on pre-2020 registrations after merger with Dadra & Nagar Haveli.",
    ),
    "DL": StateCodeInfo("DL", "Delhi", "ROC Delhi"),
    "DN": StateCodeInfo(
        "DN",
        "Dadra and Nagar Haveli and Daman and Diu",
        "ROC Ahmedabad",
    ),
    "GA": StateCodeInfo("GA", "Goa", "ROC Goa"),
    "GJ": StateCodeInfo("GJ", "Gujarat", "ROC Ahmedabad"),
    "HP": StateCodeInfo("HP", "Himachal Pradesh", "ROC Himachal Pradesh (Shimla / Chandigarh)"),
    "HR": StateCodeInfo("HR", "Haryana", "ROC Delhi & Haryana"),
    "JH": StateCodeInfo("JH", "Jharkhand", "ROC Ranchi"),
    "JK": StateCodeInfo("JK", "Jammu and Kashmir", "ROC Jammu"),
    "KA": StateCodeInfo("KA", "Karnataka", "ROC Bengaluru"),
    "KL": StateCodeInfo("KL", "Kerala", "ROC Ernakulam"),
    "LA": StateCodeInfo("LA", "Ladakh", "ROC Jammu / Ladakh UT"),
    "LD": StateCodeInfo("LD", "Lakshadweep", "ROC Ernakulam"),
    "MH": StateCodeInfo("MH", "Maharashtra", "ROC Mumbai / ROC Pune"),
    "ML": StateCodeInfo("ML", "Meghalaya", "ROC Shillong"),
    "MN": StateCodeInfo("MN", "Manipur", "ROC Guwahati / Shillong"),
    "MP": StateCodeInfo("MP", "Madhya Pradesh", "ROC Gwalior"),
    "MZ": StateCodeInfo("MZ", "Mizoram", "ROC Guwahati / Shillong"),
    "NL": StateCodeInfo("NL", "Nagaland", "ROC Guwahati / Shillong"),
    "OD": StateCodeInfo("OD", "Odisha", "ROC Cuttack"),
    "OR": StateCodeInfo(
        "OR",
        "Odisha (formerly Orissa)",
        "ROC Cuttack",
        is_legacy=True,
        note="Historical MCA state code used prior to transition to OD.",
    ),
    "PB": StateCodeInfo("PB", "Punjab", "ROC Chandigarh"),
    "PY": StateCodeInfo("PY", "Puducherry", "ROC Puducherry"),
    "RJ": StateCodeInfo("RJ", "Rajasthan", "ROC Jaipur"),
    "SK": StateCodeInfo("SK", "Sikkim", "Sikkim / ROC Gangtok"),
    "TG": StateCodeInfo(
        "TG",
        "Telangana",
        "ROC Hyderabad",
        is_legacy=True,
        note="Transitional/regional Telangana code; TS is standard in MCA CINs.",
    ),
    "TN": StateCodeInfo("TN", "Tamil Nadu", "ROC Chennai / ROC Coimbatore"),
    "TR": StateCodeInfo("TR", "Tripura", "ROC Guwahati / Shillong"),
    "TS": StateCodeInfo("TS", "Telangana", "ROC Hyderabad"),
    "UP": StateCodeInfo("UP", "Uttar Pradesh", "ROC Kanpur"),
    "UR": StateCodeInfo(
        "UR",
        "Uttarakhand (formerly Uttaranchal)",
        "ROC Uttarakhand (Dehradun)",
        is_legacy=True,
        note="Historical code issued under Uttaranchal; newer registrations use UT.",
    ),
    "UT": StateCodeInfo("UT", "Uttarakhand", "ROC Uttarakhand (Dehradun)"),
    "WB": StateCodeInfo("WB", "West Bengal", "ROC Kolkata"),
}

# Common non-MCA lookalike abbreviations (e.g., RTO or ISO codes) used for actionable error hints
LOOKALIKE_STATE_HINTS: dict[str, str] = {
    "CG": "MCA CINs use 'CT' (not 'CG') for Chhattisgarh.",
    "UK": "MCA CINs use 'UT' (or legacy 'UR', not 'UK') for Uttarakhand.",
    "BH": "MCA CINs use 'BR' (not 'BH') for Bihar.",
    "ME": "MCA CINs typically use 'ML' (not 'ME') for Meghalaya.",
    "MI": "MCA CINs typically use 'MZ' (not 'MI') for Mizoram.",
}


def get_state_info(code: str) -> StateCodeInfo | None:
    """Return authoritative metadata for a two-letter MCA state/ROC code."""
    return STATE_CODES.get(code.upper())


def get_state_hint(code: str) -> str | None:
    """Return corrective guidance if a two-letter code is a known non-MCA lookalike."""
    return LOOKALIKE_STATE_HINTS.get(code.upper())
