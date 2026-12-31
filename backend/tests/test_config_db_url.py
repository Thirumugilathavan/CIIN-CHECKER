import os
from pathlib import Path
import subprocess
import sys

import config
from app import create_app


def test_normalize_database_url_converts_render_schemes_and_preserves_parts():
    assert (
        config.normalize_database_url(
            "postgres://appuser:p%40ss%23word@dpg-123.oregon-postgres.render.com:5432/cin_checker?sslmode=require"
        )
        == "postgresql+psycopg://appuser:p%40ss%23word@dpg-123.oregon-postgres.render.com:5432/cin_checker?sslmode=require"
    )
    assert (
        config.normalize_database_url(
            "postgresql://postgres:secret@db.internal:5432/cin_checker?sslmode=require&connect_timeout=10"
        )
        == "postgresql+psycopg://postgres:secret@db.internal:5432/cin_checker?sslmode=require&connect_timeout=10"
    )
    assert (
        config.normalize_database_url("POSTGRESQL://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )


def test_normalize_database_url_preserves_existing_psycopg_and_sqlite_schemes():
    psycopg_url = "postgresql+psycopg://postgres:abc%40123@localhost:5432/cin_checker"
    assert config.normalize_database_url(psycopg_url) == psycopg_url
    assert config.normalize_database_url("sqlite:///:memory:") == "sqlite:///:memory:"
    assert (
        config.normalize_database_url("   ")
        == "postgresql+psycopg://localhost:5432/cin_checker"
    )


def test_normalize_database_url_enforces_sslmode_on_external_remote_hosts():
    # External Render PostgreSQL URL pasted without ?sslmode= gets sslmode=require
    assert (
        config.normalize_database_url(
            "postgresql://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker"
        )
        == "postgresql+psycopg://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker?sslmode=require"
    )
    assert (
        config.normalize_database_url(
            "postgres://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker?connect_timeout=10"
        )
        == "postgresql+psycopg://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker?connect_timeout=10&sslmode=require"
    )
    # Explicit sslmode=verify-full is preserved without duplication
    assert (
        config.normalize_database_url(
            "postgresql://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker?sslmode=verify-full"
        )
        == "postgresql+psycopg://user:pass@dpg-xyz.singapore-postgres.render.com/cin_checker?sslmode=verify-full"
    )


def test_parse_origins_strips_trailing_slashes_for_cors():
    assert config._parse_origins("https://app.example.com/ , https://portal.example.com/") == [
        "https://app.example.com",
        "https://portal.example.com",
    ]


def test_create_app_uses_psycopg3_driver_for_render_postgres_urls():
    app = create_app(
        "production",
        config_overrides={
            "SQLALCHEMY_DATABASE_URI": "postgresql://user:p%40ss@host.render.com:5432/cin_checker?sslmode=require",
            "SECRET_KEY": "test-secret-key",
        },
    )
    uri = app.config["SQLALCHEMY_DATABASE_URI"]
    assert uri == "postgresql+psycopg://user:p%40ss@host.render.com:5432/cin_checker?sslmode=require"

    with app.app_context():
        from app.extensions import db

        assert db.engine.dialect.name == "postgresql"
        assert db.engine.dialect.driver == "psycopg"


def test_fresh_process_normalizes_render_postgres_env_url():
    env = {
        **os.environ,
        "FLASK_ENV": "production",
        "SECRET_KEY": "render-smoke-secret",
        "DATABASE_URL": "postgres://ruser:rpass%401@dpg-xyz.oregon-postgres.render.com:5432/cin_checker?sslmode=require",
    }
    script = "\n".join(
        [
            "import run",
            "from app.extensions import db",
            "uri = run.app.config['SQLALCHEMY_DATABASE_URI']",
            "assert uri.startswith('postgresql+psycopg://'), uri",
            "assert uri.endswith('?sslmode=require'), uri",
            "with run.app.app_context():",
            "    assert db.engine.dialect.driver == 'psycopg'",
            "print('OK')",
        ]
    )
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(Path(__file__).resolve().parent.parent),
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert proc.stdout.strip() == "OK"
