from sqlalchemy.exc import OperationalError

from app.routes import stats as stats_route


def test_stats_endpoint_success(client, monkeypatch):
    monkeypatch.setattr(
        stats_route,
        "get_dataset_statistics",
        lambda: {
            "total_companies": 0,
            "total_llps": 0,
            "total_records": 0,
            "data_sources": [],
            "last_import": None,
            "last_import_date": None,
        },
    )

    response = client.get("/api/v1/stats")
    data = response.get_json()

    assert response.status_code == 200
    assert data["success"] is True
    assert data["total_records"] == 0


def test_stats_endpoint_database_unavailable(client, monkeypatch):
    def raise_err():
        raise OperationalError("SELECT", {}, Exception("down"))

    monkeypatch.setattr(stats_route, "get_dataset_statistics", raise_err)

    response = client.get("/api/v1/stats")
    assert response.status_code == 503
