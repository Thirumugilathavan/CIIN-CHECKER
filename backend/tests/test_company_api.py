from sqlalchemy.exc import OperationalError

from app.routes import companies as companies_route
from app.services.lookup_service import NOT_FOUND_MESSAGE


def test_get_company_found(client, monkeypatch):
    monkeypatch.setattr(
        companies_route,
        "lookup_company_by_cin",
        lambda cin: {"cin": cin, "company_name": "Example Corp Ltd", "company_status": "Active"},
    )

    response = client.get("/api/v1/companies/l17110mh1973plc019786")
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["database_status"] == "FOUND"
    assert data["normalized_identifier"] == "L17110MH1973PLC019786"
    assert data["record"]["company_name"] == "Example Corp Ltd"


def test_get_company_not_found(client, monkeypatch):
    monkeypatch.setattr(companies_route, "lookup_company_by_cin", lambda _cin: None)

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    data = response.get_json()

    assert response.status_code == 404
    assert data["format_valid"] is True
    assert data["database_status"] == "NOT_FOUND"
    assert data["message"] == NOT_FOUND_MESSAGE


def test_get_company_invalid_format(client):
    response = client.get("/api/v1/companies/SHORTCIN")
    data = response.get_json()

    assert response.status_code == 400
    assert data["format_valid"] is False
    assert data["database_status"] == "NOT_CHECKED"


def test_get_company_db_error(client, monkeypatch):
    def raise_err(_cin):
        raise OperationalError("SELECT", {}, Exception("conn failed"))

    monkeypatch.setattr(companies_route, "lookup_company_by_cin", raise_err)

    response = client.get("/api/v1/companies/L17110MH1973PLC019786")
    assert response.status_code == 503
