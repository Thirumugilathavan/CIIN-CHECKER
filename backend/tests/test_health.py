from app.routes import health as health_route


def test_health_endpoint_success(client, monkeypatch):
    monkeypatch.setattr(health_route, "check_database_health", lambda: (True, None))

    response = client.get("/api/v1/health")
    data = response.get_json()

    assert response.status_code == 200
    assert data == {
        "status": "success",
        "backend": "running",
        "database": "connected",
    }


def test_health_endpoint_database_unavailable(client, monkeypatch):
    monkeypatch.setattr(
        health_route,
        "check_database_health",
        lambda: (False, "connection refused"),
    )

    response = client.get("/api/v1/health")
    data = response.get_json()

    assert response.status_code == 503
    assert data["status"] == "error"
    assert data["backend"] == "running"
    assert data["database"] == "disconnected"
    assert "connection refused" not in data["message"]


def test_health_endpoint_cors_allows_configured_dev_origin(monkeypatch):
    from app import create_app

    monkeypatch.setenv("FRONTEND_URL", "http://localhost:4173")
    # Re-evaluate config with updated env
    from config import _expand_dev_loopback_origins, _parse_origins

    dev_app = create_app("development")
    dev_app.config["CORS_ORIGINS"] = _expand_dev_loopback_origins(
        _parse_origins("http://localhost:4173")
    )
    from app.extensions import cors

    cors.init_app(dev_app, resources={r"/api/*": {"origins": dev_app.config["CORS_ORIGINS"]}})

    monkeypatch.setattr(health_route, "check_database_health", lambda: (False, "down"))
    res = dev_app.test_client().get("/api/v1/health", headers={"Origin": "http://127.0.0.1:4173"})
    assert res.status_code == 503
    assert res.headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:4173"

