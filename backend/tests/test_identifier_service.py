from app.services.identifier_service import detect_identifier_type, validate_single_identifier


def test_detect_identifier_type_distinguishes_cin_llpin_and_unknown():
    assert detect_identifier_type("L17110MH1973PLC019786") == "CIN"
    assert detect_identifier_type("U72200MH2018PTC12345") == "CIN"
    assert detect_identifier_type("AAA-1234") == "LLPIN"
    assert detect_identifier_type("aaa1234") == "LLPIN"
    assert detect_identifier_type("INVALID123") == "UNKNOWN"
    assert detect_identifier_type("   ") == "UNKNOWN"


def test_validate_single_identifier_handles_unknown_and_non_string():
    unknown = validate_single_identifier("INVALID123")
    assert unknown["identifier_type"] == "UNKNOWN"
    assert unknown["format_valid"] is False
    assert unknown["validation_status"] == "UNKNOWN_IDENTIFIER"

    non_str = validate_single_identifier(12345)
    assert non_str["identifier_type"] == "UNKNOWN"
    assert non_str["format_valid"] is False
    assert non_str["errors"][0]["code"] == "INVALID_INPUT_TYPE"
