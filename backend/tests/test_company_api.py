import requests
from sqlalchemy.exc import OperationalError

from app.routes import companies as companies_route
from app.services import data_gov_client, lookup_service
from app.services.data_gov_client import DataGovApiError, fetch_company_by_cin
from app.services.lookup_service import API_NOT_FOUND_MESSAGE


def test_get_company_live_api_match_does_not_persist_to_db(client, monkeypatch):
    monkeypatch.setattr(
        lookup_service,
        "fetch_company_by_cin",
        lambda cin: {
            "matched": True,
            "raw_record": {
                "CIN": cin,
                "CompanyName": "RELIANCE INDUSTRIES LIMITED",
                "CompanyStatus": "Active",
                "CompanyStateCode": "Maharashtra",
                "CompanyROCcode": "ROC Mumbai",
                "Listingstatus": "Listed",
                "CompanyClass": "Public",
                "CompanyCategory": "Company limited by shares",
                "CompanySubCategory": "Non-government company",
                "AuthorizedCapital": "150000000000",
                "PaidupCapital": "67660000000",
                "CompanyRegistrationdate_date": "1973-05-08",
                "Registered_Office_Address": "3RD FLOOR MAKER CHAMBERS IV NARIMAN POINT MUMBAI",
                "nic_code": "17110",
                "CompanyIndustrialClassification": "Manufacturing (Textiles)",
            },
            "updated_date": "2026-10-13T09:47:32Z",
            "coverage_note": "Test coverage note",
        },
    )
    # Local fallback lookup must NOT be called when live API returned a match
    monkeypatch.setattr(
        lookup_service,
        "lookup_company_by_cin",
        lambda _cin: (_ for _ in ()).throw(AssertionError("Local fallback should not run on live match")),
    )

    response = client.get("/api/v1/companies/l17110mh1973plc019786")
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["database_status"] == "FOUND"
    assert data["lookup_source"] == "DATA_GOV_LIVE_API"
    assert data["is_live_api"] is True
    assert data["is_fallback"] is False
    assert data["normalized_identifier"] == "L17110MH1973PLC019786"
    assert data["record"]["company_name"] == "RELIANCE INDUSTRIES LIMITED"
    assert data["record"]["id"] is None


def test_get_company_live_api_no_match_returns_404_without_fake_db_hit(client, monkeypatch):
    monkeypatch.setattr(
        lookup_service,
        "fetch_company_by_cin",
        lambda _cin: {
            "matched": False,
            "raw_record": None,
            "updated_date": "2026-10-13T09:47:32Z",
            "coverage_note": "Test coverage note",
        },
    )

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 404
    assert data["success"] is False
    assert data["format_valid"] is True
    assert data["database_status"] == "NOT_FOUND"
    assert data["lookup_source"] == "DATA_GOV_LIVE_API"
    assert data["message"] == API_NOT_FOUND_MESSAGE


def test_get_company_invalid_format_skips_api(client, monkeypatch):
    monkeypatch.setattr(
        lookup_service,
        "fetch_company_by_cin",
        lambda _cin: (_ for _ in ()).throw(AssertionError("API must not be called on invalid CIN")),
    )

    response = client.get("/api/v1/companies/SHORTCIN")
    data = response.get_json()

    assert response.status_code == 400
    assert data["format_valid"] is False
    assert data["database_status"] == "NOT_CHECKED"
    assert data["lookup_source"] == "NONE"


def test_get_company_api_timeout_without_local_fallback_returns_504(client, monkeypatch):
    def fail_timeout(_cin):
        raise DataGovApiError("Timed out waiting for data.gov.in API response.", status_code=504)

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fail_timeout)
    monkeypatch.setattr(lookup_service, "lookup_company_by_cin", lambda _cin: None)

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 504
    assert data["success"] is False
    assert data["error"] == "API_TIMEOUT"
    assert data["database_status"] == "API_ERROR"
    assert data["lookup_source"] == "API_ERROR"
    assert data["format_valid"] is True


def test_get_company_api_unavailable_uses_local_fallback_with_warning(client, monkeypatch):
    def fail_api(_cin):
        raise DataGovApiError("Network error calling data.gov.in API", status_code=503, error_code="API_UNAVAILABLE")

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fail_api)
    monkeypatch.setattr(
        lookup_service,
        "lookup_company_by_cin",
        lambda cin: {"cin": cin, "company_name": "Fallback Local Corp Ltd", "company_status": "Active"},
    )

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["database_status"] == "FOUND"
    assert data["lookup_source"] == "LOCAL_FALLBACK"
    assert data["is_fallback"] is True
    assert data["is_live_api"] is False
    assert "outdated" in data["message"].lower()
    assert data["record"]["company_name"] == "Fallback Local Corp Ltd"


def test_get_company_api_and_db_both_fail_returns_503(client, monkeypatch):
    def fail_api(_cin):
        raise DataGovApiError("Upstream 503", status_code=503, error_code="API_UNAVAILABLE")

    def fail_db(_cin):
        raise OperationalError("SELECT", {}, Exception("db down"))

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fail_api)
    monkeypatch.setattr(lookup_service, "lookup_company_by_cin", fail_db)

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 503
    assert data["error"] == "API_UNAVAILABLE"
    assert data["database_status"] == "API_ERROR"
    assert "db down" not in data["message"]


def test_get_company_api_rate_limited_returns_429(client, monkeypatch):
    def fail_rl(_cin):
        raise DataGovApiError("Rate limit", status_code=429, error_code="RATE_LIMITED")

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fail_rl)
    monkeypatch.setattr(lookup_service, "lookup_company_by_cin", lambda _cin: None)

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 429
    assert data["error"] == "RATE_LIMITED"
    assert data["database_status"] == "API_ERROR"
    assert "too many requests" in data["message"].lower()


def test_fetch_company_by_cin_handles_malformed_json_and_exact_case(app, monkeypatch):
    app.config.update(
        DATA_GOV_API_KEY="TEST_SECRET_ABC",
        DATA_GOV_API_BASE_URL="https://api.data.gov.in/resource/test",
        DATA_GOV_MIN_INTERVAL_SECONDS=0.0,
    )

    class BadJsonResp:
        status_code = 200
        headers = {}

        @staticmethod
        def json():
            raise ValueError("not valid json")

    monkeypatch.setattr(data_gov_client.requests, "get", lambda *_a, **_kw: BadJsonResp())
    with app.app_context():
        try:
            fetch_company_by_cin("l17110mh1973plc019786", max_retries=1, backoff_base=0.0)
            raise AssertionError("Expected DataGovApiError on invalid JSON")
        except DataGovApiError as exc:
            assert exc.status_code == 502
            assert "TEST_SECRET_ABC" not in str(exc)

    seen_params = {}

    class ValidExactResp:
        status_code = 200
        headers = {}

        @staticmethod
        def json():
            return {
                "records": [{"CIN": "L17110MH1973PLC019786", "CompanyName": "RELIANCE"}],
                "updated_date": "2026-10-13T09:47:32Z",
            }

    def capture_get(_url, params=None, **_kwargs):
        seen_params.update(params or {})
        return ValidExactResp()

    monkeypatch.setattr(data_gov_client.requests, "get", capture_get)
    with app.app_context():
        res = fetch_company_by_cin(" l17110mh1973plc019786 ", max_retries=1, backoff_base=0.0)
        assert seen_params["filters[CIN]"] == "L17110MH1973PLC019786"
        assert res["matched"] is True
        assert res["raw_record"]["CompanyName"] == "RELIANCE"
