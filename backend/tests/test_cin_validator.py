from datetime import datetime, timezone

from app.services.cin_validator import validate_cin


def test_valid_listed_cin_decoding():
    result = validate_cin("L17110MH1973PLC019786")

    assert result["format_valid"] is True
    assert result["validation_status"] == "VALID_FORMAT"
    assert result["identifier_type"] == "CIN"
    assert result["errors"] == []

    decoded = result["decoded"]
    assert decoded["listing_indicator"] == "L"
    assert decoded["industry_code"] == "17110"
    assert decoded["state_code"] == "MH"
    assert decoded["state_name"] == "Maharashtra"
    assert decoded["incorporation_year"] == 1973
    assert decoded["company_type_code"] == "PLC"
    assert decoded["company_type_recognized"] is True
    assert decoded["registration_number"] == "019786"


def test_lowercase_and_surrounding_whitespace_normalization():
    result = validate_cin("   u72200ka2010ptc054321 \t ")

    assert result["format_valid"] is True
    assert result["original_input"] == "   u72200ka2010ptc054321 \t "
    assert result["normalized_identifier"] == "U72200KA2010PTC054321"
    assert result["decoded"]["listing_indicator"] == "U"
    assert result["decoded"]["state_code"] == "KA"
    assert result["decoded"]["company_type_code"] == "PTC"
    assert len(result["notes"]) >= 2


def test_legacy_state_codes_and_historical_year():
    for code in ("OR", "UR", "DD", "TG"):
        cin = f"U01132{code}1995PLC000043"
        result = validate_cin(cin)
        assert result["format_valid"] is True, f"Expected legacy code {code} to be valid"
        assert result["decoded"]["state_is_legacy"] is True

    historical = validate_cin("U01132AS1890PLC000043")
    assert historical["format_valid"] is True
    assert historical["decoded"]["incorporation_year"] == 1890
    assert historical["decoded"]["incorporation_year_era_note"] is not None


def test_invalid_length_returns_precise_error():
    short_result = validate_cin("L17110MH1973PLC01978")
    assert short_result["format_valid"] is False
    assert short_result["validation_status"] == "INVALID_FORMAT"
    assert short_result["errors"][0]["code"] == "CIN_INVALID_LENGTH"
    assert "20" in short_result["errors"][0]["reason"]

    long_result = validate_cin("L17110MH1973PLC0197867")
    assert long_result["format_valid"] is False
    assert long_result["errors"][0]["code"] == "CIN_INVALID_LENGTH"
    assert "22" in long_result["errors"][0]["reason"]


def test_invalid_listing_indicator_position_1():
    result = validate_cin("X17110MH1973PLC019786")

    assert result["format_valid"] is False
    codes = [err["code"] for err in result["errors"]]
    assert "CIN_INVALID_LISTING_INDICATOR" in codes


def test_invalid_industry_code_and_registration_number():
    result = validate_cin("U17A10MH2015PTC01978B")

    assert result["format_valid"] is False
    codes = [err["code"] for err in result["errors"]]
    assert "CIN_INVALID_INDUSTRY_CODE" in codes
    assert "CIN_INVALID_REGISTRATION_NUMBER" in codes


def test_unrecognized_state_code_and_lookalike_hint():
    result_unknown = validate_cin("U72200XX2015PTC123456")
    assert result_unknown["format_valid"] is False
    assert result_unknown["errors"][0]["code"] == "CIN_UNRECOGNIZED_STATE_CODE"

    result_cg = validate_cin("U72200CG2015PTC123456")
    assert result_cg["format_valid"] is False
    assert "CT" in result_cg["errors"][0]["remediation"]


def test_invalid_incorporation_year_bounds_and_non_numeric():
    non_numeric = validate_cin("U72200MH20A5PTC123456")
    assert non_numeric["format_valid"] is False
    assert non_numeric["errors"][0]["code"] == "CIN_NON_NUMERIC_YEAR"

    too_old = validate_cin("U72200MH1800PTC123456")
    assert too_old["format_valid"] is False
    assert too_old["errors"][0]["code"] == "CIN_OUT_OF_RANGE_YEAR"

    next_year = datetime.now(timezone.utc).year + 1
    future = validate_cin(f"U72200MH{next_year}PTC123456")
    assert future["format_valid"] is False
    assert future["errors"][0]["code"] == "CIN_OUT_OF_RANGE_YEAR"


def test_unknown_but_structurally_valid_company_type_is_not_rejected():
    result = validate_cin("U72200MH2018XYZ123456")

    assert result["format_valid"] is True
    assert result["validation_status"] == "VALID_FORMAT"
    assert result["decoded"]["company_type_code"] == "XYZ"
    assert result["decoded"]["company_type_recognized"] is False
    warning_codes = [w["code"] for w in result["warnings"]]
    assert "CIN_UNMAPPED_COMPANY_TYPE" in warning_codes


def test_invalid_company_type_digits_fails_validation():
    result = validate_cin("U72200MH2018P1C123456")

    assert result["format_valid"] is False
    codes = [err["code"] for err in result["errors"]]
    assert "CIN_INVALID_COMPANY_TYPE_FORMAT" in codes
