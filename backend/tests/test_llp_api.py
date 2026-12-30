from sqlalchemy.exc import OperationalError

from app.routes import llps as llps_route
from app.services.lookup_service import NOT_FOUND_MESSAGE


def test_get_llp_found_and_normalized(client, monkeypatch):
    monkeypatch.setattr(
        llps_route,
        "lookup_llp_by_llpin",
        lambda llpin: {"llpin": llpin, "llp_name": "Example Ventures LLP", "llp_status": "Active"},
    )

    response = client.get("/api/v1/llps/aaa1234")
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["normalized_identifier"] == "AAA-1234"
    assert data["database_status"] == "FOUND"
    assert data["record"]["llp_name"] == "Example Ventures LLP"


def test_get_llp_not_found(client, monkeypatch):
    monkeypatch.setattr(llps_route, "lookup_llp_by_llpin", lambda _llpin: None)

    response = client.get("/api/v1/llps/AAA-1234")
    data = response.get_json()

    assert response.status_code == 404
    assert data["format_valid"] is True
    assert data["database_status"] == "NOT_FOUND"
    assert data["message"] == NOT_FOUND_MESSAGE


def test_get_llp_invalid_format(client):
    response = client.get("/api/v1/llps/123-ABCD")
    data = response.get_json()

    assert response.status_code == 400
    assert data["format_valid"] is False
    assert data["database_status"] == "NOT_CHECKED"


def test_get_llp_db_error(client, monkeypatch):
    def raise_err(_llpin):
        raise OperationalError("SELECT", {}, Exception("conn failed"))

    monkeypatch.setattr(llps_route, "lookup_llp_by_llpin", raise_err)

    response = client.get("/api/v1/llps/AAA-1234")
    assert response.status_code == 503
