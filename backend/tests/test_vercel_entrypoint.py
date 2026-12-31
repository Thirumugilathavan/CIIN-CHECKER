import json
import os
from pathlib import Path
import subprocess
import sys

from sqlalchemy.pool import NullPool

import config

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_vercel_json_routes_api_and_spa_cleanly():
    vercel_cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert vercel_cfg["outputDirectory"] == "frontend/dist"
    assert "cd frontend" in vercel_cfg["buildCommand"]
    assert "api/index.py" in vercel_cfg["functions"]

    rewrites = vercel_cfg["rewrites"]
    assert rewrites[0] == {"source": "/api/(.*)", "destination": "/api/index"}
    assert rewrites[1]["destination"] == "/index.html"

    # Root requirements.txt & .python-version present for Vercel Python runtime
    root_reqs = (REPO_ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "Flask>=" in root_reqs
    assert "psycopg[binary]>=" in root_reqs
    assert "gunicorn" not in root_reqs.lower()
    assert (REPO_ROOT / ".python-version").read_text(encoding="utf-8").strip() == "3.12"


def test_config_enables_nullpool_and_vercel_origin_when_vercel_env_set(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_URL", "cin-checker-preview.vercel.app")
    assert config._build_engine_options() == {"poolclass": NullPool}

    origins = config._parse_origins("https://custom.filesure.in/")
    assert "https://custom.filesure.in" in origins
    assert "https://cin-checker-preview.vercel.app" in origins


def test_vercel_api_entrypoint_exports_flask_app_and_handles_routes():
    env = {
        **os.environ,
        "VERCEL": "1",
        "SECRET_KEY": "vercel-entrypoint-test-secret",
    }
    script = "\n".join(
        [
            "from api.index import app",
            "rules = {r.rule for r in app.url_map.iter_rules()}",
            "expected = {",
            "  '/api/v1/health',",
            "  '/api/v1/validate',",
            "  '/api/v1/companies/<path:cin>',",
            "  '/api/v1/llps/<path:llpin>',",
            "  '/api/v1/stats',",
            "}",
            "missing = expected - rules",
            "assert not missing, f'Missing routes: {missing}'",
            "assert app.config['COMPANY_BULK_IMPORT_ENABLED'] is False",
            "assert app.config['SQLALCHEMY_ENGINE_OPTIONS']['poolclass'].__name__ == 'NullPool'",
            "client = app.test_client()",
            "h = client.get('/api/v1/health')",
            "assert h.status_code == 200 and h.get_json()['database'] == 'connected'",
            "llp = client.get('/api/v1/llps/AAY-4691')",
            "assert llp.status_code == 200 and llp.get_json()['verification_status'] == 'NAME_UNAVAILABLE'",
            "print('VERCEL_ENTRYPOINT_OK')",
        ]
    )
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert proc.stdout.strip() == "VERCEL_ENTRYPOINT_OK"
