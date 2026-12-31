import json
import os
from pathlib import Path
import subprocess
import sys

from sqlalchemy.pool import NullPool

import config

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_vercel_services_config_matches_official_schema_and_no_duplicate_root_app():
    vercel_cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))

    # Duplicate root Flask wrappers must not exist (would trigger 3 detected apps on Vercel)
    assert not (REPO_ROOT / "api").exists()
    assert not (REPO_ROOT / "requirements.txt").exists()
    assert not (REPO_ROOT / ".python-version").exists()

    # Services-mode forbidden top-level keys must not be at root
    for forbidden_top in ("buildCommand", "outputDirectory", "installCommand", "framework", "functions"):
        assert forbidden_top not in vercel_cfg

    services = vercel_cfg["services"]
    assert set(services.keys()) == {"frontend", "backend"}

    assert services["frontend"]["root"] == "frontend"
    assert services["frontend"]["framework"] == "vite"
    assert services["frontend"]["outputDirectory"] == "dist"
    assert "bindings" not in services["frontend"]

    assert services["backend"]["root"] == "backend"
    assert services["backend"]["framework"] == "flask"
    assert services["backend"]["entrypoint"] == "run.py"
    assert (REPO_ROOT / "backend" / "run.py").is_file()
    assert (REPO_ROOT / "backend" / "requirements.txt").is_file()
    assert (REPO_ROOT / "backend" / ".python-version").read_text(encoding="utf-8").strip() == "3.12"

    rewrites = vercel_cfg["rewrites"]
    assert rewrites[0] == {"source": "/api/(.*)", "destination": {"service": "backend"}}
    assert rewrites[-1] == {"source": "/(.*)", "destination": {"service": "frontend"}}


def test_config_enables_nullpool_and_vercel_origin_when_vercel_env_set(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_URL", "cin-checker-preview.vercel.app")
    assert config._build_engine_options() == {"poolclass": NullPool}

    origins = config._parse_origins("https://custom.filesure.in/")
    assert "https://custom.filesure.in" in origins
    assert "https://cin-checker-preview.vercel.app" in origins


def test_canonical_backend_entrypoint_run_py_on_vercel_env():
    env = {
        **os.environ,
        "VERCEL": "1",
        "SECRET_KEY": "vercel-services-test-secret",
    }
    env.pop("FLASK_ENV", None)
    script = "\n".join(
        [
            "import run",
            "rules = {r.rule for r in run.app.url_map.iter_rules()}",
            "expected = {",
            "  '/api/v1/health',",
            "  '/api/v1/validate',",
            "  '/api/v1/companies/<path:cin>',",
            "  '/api/v1/llps/<path:llpin>',",
            "  '/api/v1/stats',",
            "}",
            "missing = expected - rules",
            "assert not missing, f'Missing routes: {missing}'",
            "assert run.app.debug is False",
            "assert run.app.config['COMPANY_BULK_IMPORT_ENABLED'] is False",
            "assert run.app.config['SQLALCHEMY_ENGINE_OPTIONS']['poolclass'].__name__ == 'NullPool'",
            "client = run.app.test_client()",
            "h = client.get('/api/v1/health')",
            "assert h.status_code == 200 and h.get_json()['database'] == 'connected'",
            "llp = client.get('/api/v1/llps/AAY-4691')",
            "assert llp.status_code == 200 and llp.get_json()['verification_status'] == 'NAME_UNAVAILABLE'",
            "print('VERCEL_BACKEND_RUN_PY_OK')",
        ]
    )
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(REPO_ROOT / "backend"),
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert proc.stdout.strip() == "VERCEL_BACKEND_RUN_PY_OK"
