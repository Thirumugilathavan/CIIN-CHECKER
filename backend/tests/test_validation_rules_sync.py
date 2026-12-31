import json
from pathlib import Path

from app.services.cin_validator import validate_cin
from app.services.identifier_service import detect_identifier_type, validate_single_identifier
from app.services.lookup_service import LLP_COVERAGE_NOTE
from app.utils.company_types import COMPANY_TYPES
from app.utils.state_codes import STATE_CODES

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_shared_validation_rules_are_synchronized_across_root_backend_and_frontend():
    root_text = (REPO_ROOT / "validation_rules.json").read_text(encoding="utf-8")
    backend_text = (
        REPO_ROOT / "backend" / "app" / "utils" / "validation_rules.json"
    ).read_text(encoding="utf-8")
    frontend_text = (
        REPO_ROOT / "frontend" / "src" / "utils" / "validation_rules.json"
    ).read_text(encoding="utf-8")

    assert root_text == backend_text == frontend_text

    parsed = json.loads(root_text)
    assert len(STATE_CODES) == len(parsed["cin"]["state_codes"]) == 40
    assert len(COMPANY_TYPES) == len(parsed["cin"]["company_types"]) == 12
    assert {"DD", "OR", "TG", "UR"}.issubset(STATE_CODES.keys())


def test_classification_avoids_mislabeling_hyphenated_words_as_llpin():
    for generic in ("BAD-CIN", "FOO-BAR", "HELLO-WORLD", "TEST-STRING", "INVALID-ID", "NOT-A-CIN"):
        assert detect_identifier_type(generic) == "UNKNOWN"
        res = validate_single_identifier(generic)
        assert res["identifier_type"] == "UNKNOWN"
        assert res["format_valid"] is False
        assert res["validation_status"] == "UNKNOWN_IDENTIFIER"

    # Valid LLPINs
    for valid_llp in ("AAY-4691", "AAA-0037", "ZZZ-9999", "aaa1234", "AAA 1234"):
        assert detect_identifier_type(valid_llp) == "LLPIN"
        res = validate_single_identifier(valid_llp)
        assert res["format_valid"] is True

    # Near-miss / malformed LLPINs retain position-specific LLPIN diagnostics
    for malformed_llp in ("AA-1234", "AAA-123", "123-ABCD", "A1A-1234", "AAA-12A4", "AAA--1234"):
        assert detect_identifier_type(malformed_llp) == "LLPIN"
        res = validate_single_identifier(malformed_llp)
        assert res["format_valid"] is False
        assert res["validation_status"] == "INVALID_FORMAT"


def test_double_concatenated_cin_gives_separator_hint():
    joined = "L17110MH1973PLC019786L22210MH1995PLC084781"
    res = validate_cin(joined)
    assert res["format_valid"] is False
    assert "without a separator" in res["errors"][0]["remediation"]


def test_security_headers_and_llp_coverage_disclosure(client, monkeypatch):
    from app.routes import llps as llps_route

    health = client.get("/api/v1/health")
    assert health.headers.get("X-Content-Type-Options") == "nosniff"
    assert health.headers.get("X-Frame-Options") == "DENY"
    assert health.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"

    monkeypatch.setattr(llps_route, "lookup_llp_by_llpin", lambda _llpin: None)
    llp_res = client.get("/api/v1/llps/ZZZ-9999")
    assert llp_res.status_code == 404
    data = llp_res.get_json()
    assert data["coverage_note"] == LLP_COVERAGE_NOTE
    assert "25,259" in data["coverage_note"]
