from sqlalchemy.exc import OperationalError

from app.routes import validation as validation_route
from app.services.lookup_service import NOT_FOUND_MESSAGE


def test_bulk_validate_mixed_found_and_not_found(client, monkeypatch):
    sample_company = {
        "id": 1,
        "cin": "L17110MH1973PLC019786",
        "company_name": "Sample Registered Company Ltd",
        "company_status": "Active",
        "registered_state": "Maharashtra",
        "source": None,
        "last_verified_at": None,
    }
    monkeypatch.setattr(
        validation_route,
        "bulk_lookup_records",
        lambda cins, llpins: ({"L17110MH1973PLC019786": sample_company}, {}),
    )

    response = client.post(
        "/api/v1/validate",
        json={
            "identifiers": [
                "l17110mh1973plc019786",
                "AAA-1234",
                "INVALID123",
                "U72200XX2020PTC123456",
                99999,
            ]
        },
    )
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["total"] == 5
    assert data["summary"]["valid_format"] == 2
    assert data["summary"]["found_in_database"] == 1
    assert data["summary"]["not_found_in_database"] == 1

    cin_item, llpin_item, unknown_item, bad_state_item, non_str_item = data["results"]
    assert cin_item["database_status"] == "FOUND"
    assert cin_item["record"]["company_name"] == "Sample Registered Company Ltd"

    assert llpin_item["identifier_type"] == "LLPIN"
    assert llpin_item["format_valid"] is True
    assert llpin_item["database_status"] == "NOT_FOUND"
    assert llpin_item["message"] == NOT_FOUND_MESSAGE

    assert unknown_item["validation_status"] == "UNKNOWN_IDENTIFIER"
    assert unknown_item["database_status"] == "NOT_CHECKED"

    assert bad_state_item["validation_status"] == "INVALID_FORMAT"
    assert bad_state_item["database_status"] == "NOT_CHECKED"

    assert non_str_item["validation_status"] == "UNKNOWN_IDENTIFIER"


def test_bulk_validate_empty_list(client):
    response = client.post("/api/v1/validate", json={"identifiers": []})
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["total"] == 0
    assert data["results"] == []


def test_bulk_validate_malformed_json_and_invalid_payload(client):
    malformed = client.post(
        "/api/v1/validate",
        data="{not-json",
        content_type="application/json",
    )
    assert malformed.status_code == 400
    assert malformed.get_json()["error"] == "MALFORMED_JSON"

    wrong_type = client.post("/api/v1/validate", json={"identifiers": "L17110MH1973PLC019786"})
    assert wrong_type.status_code == 400
    assert wrong_type.get_json()["error"] == "INVALID_IDENTIFIERS_FIELD"


def test_bulk_validate_enforces_500_limit(client):
    too_many = ["AAA-1234"] * 501
    response = client.post("/api/v1/validate", json={"identifiers": too_many})
    data = response.get_json()

    assert response.status_code == 400
    assert data["error"] == "BATCH_LIMIT_EXCEEDED"
    assert data["details"]["max_limit"] == 500


def test_bulk_validate_database_failure_returns_safe_503(client, monkeypatch):
    def fail_lookup(*_args, **_kwargs):
        raise OperationalError("SELECT 1", {}, Exception("db down"))

    monkeypatch.setattr(validation_route, "bulk_lookup_records", fail_lookup)

    response = client.post("/api/v1/validate", json={"identifiers": ["L17110MH1973PLC019786"]})
    data = response.get_json()

    assert response.status_code == 503
    assert data["error"] == "DATABASE_UNAVAILABLE"
    assert "db down" not in data["message"]
