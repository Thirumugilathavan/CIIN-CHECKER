from app.services.llpin_validator import validate_llpin


def test_valid_canonical_llpin():
    result = validate_llpin("AAA-1234")

    assert result["format_valid"] is True
    assert result["validation_status"] == "VALID_FORMAT"
    assert result["identifier_type"] == "LLPIN"
    assert result["normalized_identifier"] == "AAA-1234"
    assert result["errors"] == []
    assert result["decoded"]["prefix"] == "AAA"
    assert result["decoded"]["numeric_suffix"] == "1234"
    # Ensure no CIN attributes are invented for LLPIN
    assert "state_code" not in result["decoded"]
    assert "incorporation_year" not in result["decoded"]
    assert "listing_indicator" not in result["decoded"]


def test_llpin_lowercase_and_whitespace_normalization():
    result = validate_llpin("  aab-9876  ")

    assert result["format_valid"] is True
    assert result["normalized_identifier"] == "AAB-9876"
    assert result["original_input"] == "  aab-9876  "


def test_llpin_optional_separator_normalization():
    compact = validate_llpin("aac4567")
    assert compact["format_valid"] is True
    assert compact["normalized_identifier"] == "AAC-4567"
    assert any(w["code"] == "LLPIN_SEPARATOR_NORMALIZED" for w in compact["warnings"])

    spaced = validate_llpin("AAD 0012")
    assert spaced["format_valid"] is True
    assert spaced["normalized_identifier"] == "AAD-0012"


def test_llpin_invalid_lengths_and_positions():
    short_prefix = validate_llpin("AA-1234")
    assert short_prefix["format_valid"] is False
    assert short_prefix["errors"][0]["code"] == "LLPIN_INVALID_LENGTH"

    short_suffix = validate_llpin("AAA-123")
    assert short_suffix["format_valid"] is False
    assert short_suffix["errors"][0]["code"] == "LLPIN_INVALID_LENGTH"

    digit_in_prefix = validate_llpin("A1A-1234")
    assert digit_in_prefix["format_valid"] is False
    assert any(e["code"] == "LLPIN_INVALID_PREFIX" for e in digit_in_prefix["errors"])

    letter_in_suffix = validate_llpin("AAA-12A4")
    assert letter_in_suffix["format_valid"] is False
    assert any(e["code"] == "LLPIN_INVALID_SUFFIX" for e in letter_in_suffix["errors"])

    double_hyphen = validate_llpin("AAA--1234")
    assert double_hyphen["format_valid"] is False
    assert any(e["code"] == "LLPIN_MALFORMED_SEPARATOR" for e in double_hyphen["errors"])
