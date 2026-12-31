from app.extensions import db
from app.models import Company
from app.services import lookup_service
from app.services.data_gov_client import DATA_COVERAGE_NOTE, DataGovApiError


def test_bulk_validate_mixed_concurrent_dedup_unknown_type_and_zero_db_writes(
    app, client, monkeypatch
):
    with app.app_context():
        before_count = db.session.query(Company).count()

    fetched_cins: list[str] = []

    def fake_fetch_company_by_cin(cin: str):
        fetched_cins.append(cin)
        if cin == "L17110MH1973PLC019786":
            return {
                "matched": True,
                "raw_record": {
                    "CIN": "L17110MH1973PLC019786",
                    "CompanyName": "RELIANCE INDUSTRIES LIMITED",
                    "CompanyStatus": "Active",
                    "Listingstatus": "Listed",
                    "CompanyCategory": "Company limited by shares",
                    "CompanySubCategory": "Non-government company",
                    "CompanyClass": "Public",
                    "CompanyStateCode": "Maharashtra",
                    "CompanyROCcode": "ROC Mumbai",
                    "CompanyRegistrationdate_date": "1973-05-08",
                },
                "updated_date": "2023-11-03",
                "coverage_note": DATA_COVERAGE_NOTE,
            }
        if cin == "L22210MH1995PLC084781":
            return {
                "matched": True,
                "raw_record": {
                    "CIN": "L22210MH1995PLC084781",
                    "CompanyName": "TATA CONSULTANCY SERVICES LIMITED",
                    "CompanyStatus": "Active",
                },
                "updated_date": "2023-11-03",
                "coverage_note": DATA_COVERAGE_NOTE,
            }
        return {
            "matched": False,
            "raw_record": None,
            "updated_date": "2023-11-03",
            "coverage_note": DATA_COVERAGE_NOTE,
        }

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fake_fetch_company_by_cin)
    monkeypatch.setattr(lookup_service, "lookup_company_by_cin", lambda _cin: None)
    monkeypatch.setattr(
        lookup_service,
        "lookup_llp_by_llpin",
        lambda llpin: {
            "llpin": llpin,
            "llp_name": "KONGU TEXTILE LLP",
            "llp_status": "Active",
            "registered_state": "Tamil Nadu",
            "roc_code": "ROC Coimbatore",
            "district": "Coimbatore",
        }
        if llpin == "AAY-4691"
        else None,
    )

    payload = {
        "identifiers": [
            "L17110MH1973PLC019786",
            "l17110mh1973plc019786",  # Duplicate in different case
            "L22210MH1995PLC084781",
            "U74999DL2020XYZ123456",  # Structurally valid CIN with unknown 3-letter type XYZ
            "BAD-CIN",
            "AAY4691",
        ]
    }
    response = client.post("/api/v1/validate", json=payload)
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert len(data["results"]) == 6

    # Unique valid CINs queried only once (deduplicated before live API thread pool)
    assert sorted(fetched_cins) == sorted(
        ["L17110MH1973PLC019786", "L22210MH1995PLC084781", "U74999DL2020XYZ123456"]
    )

    by_input = {row["original_input"]: row for row in data["results"]}
    assert by_input["L17110MH1973PLC019786"]["database_status"] == "FOUND"
    assert by_input["l17110mh1973plc019786"]["database_status"] == "FOUND"
    assert by_input["L22210MH1995PLC084781"]["record"]["company_name"] == "TATA CONSULTANCY SERVICES LIMITED"
    assert by_input["U74999DL2020XYZ123456"]["format_valid"] is True
    assert by_input["U74999DL2020XYZ123456"]["database_status"] == "NOT_FOUND"
    assert len(by_input["U74999DL2020XYZ123456"]["warnings"]) >= 1
    assert by_input["BAD-CIN"]["format_valid"] is False
    assert by_input["BAD-CIN"]["database_status"] == "NOT_CHECKED"
    assert by_input["AAY4691"]["normalized_identifier"] == "AAY-4691"
    assert by_input["AAY4691"]["database_status"] == "FOUND"

    with app.app_context():
        after_count = db.session.query(Company).count()
    assert after_count == before_count


def test_bulk_validate_handles_partial_timeouts_and_rate_limits(client, monkeypatch):
    def fake_fetch(cin: str):
        if cin == "L17110MH1973PLC019786":
            return {
                "matched": True,
                "raw_record": {
                    "CIN": cin,
                    "CompanyName": "RELIANCE INDUSTRIES LIMITED",
                    "CompanyStatus": "Active",
                },
                "updated_date": "2023-11-03",
                "coverage_note": DATA_COVERAGE_NOTE,
            }
        if cin == "U74999MH2019PTC100001":
            raise DataGovApiError("Timed out talking to upstream", status_code=504, error_code="API_TIMEOUT")
        raise DataGovApiError("Upstream 429", status_code=429, error_code="RATE_LIMITED")

    monkeypatch.setattr(lookup_service, "fetch_company_by_cin", fake_fetch)
    monkeypatch.setattr(lookup_service, "lookup_company_by_cin", lambda _cin: None)

    response = client.post(
        "/api/v1/validate",
        json={
            "identifiers": [
                "L17110MH1973PLC019786",
                "U74999MH2019PTC100001",
                "U74999MH2019PTC100002",
            ]
        },
    )
    data = response.get_json()

    assert response.status_code == 200
    assert len(data["results"]) == 3

    by_cin = {r["normalized_identifier"]: r for r in data["results"]}
    assert by_cin["L17110MH1973PLC019786"]["database_status"] == "FOUND"
    assert by_cin["U74999MH2019PTC100001"]["database_status"] == "API_ERROR"
    assert by_cin["U74999MH2019PTC100001"]["error_type"] == "API_TIMEOUT"
    assert "Timed out talking to upstream" not in by_cin["U74999MH2019PTC100001"]["message"]
    assert by_cin["U74999MH2019PTC100002"]["database_status"] == "API_ERROR"
    assert by_cin["U74999MH2019PTC100002"]["error_type"] == "RATE_LIMITED"


def test_bulk_validate_rejects_above_500_limit(client):
    oversized = [f"U74999MH2020PTC{i:06d}" for i in range(501)]
    response = client.post("/api/v1/validate", json={"identifiers": oversized})
    data = response.get_json()

    assert response.status_code == 400
    assert data["success"] is False
    assert "500" in data["message"]
