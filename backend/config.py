import os
from pathlib import Path
from urllib.parse import urlparse
from dotenv import load_dotenv
from sqlalchemy.pool import NullPool

load_dotenv(Path(__file__).resolve().parent / ".env")


def _parse_int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _parse_origins(raw: str | None) -> list[str]:
    origins = (
        [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip().rstrip("/")]
        if raw
        else ["http://localhost:5173", "http://127.0.0.1:5173"]
    )
    if os.getenv("VERCEL"):
        for env_key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host = (os.getenv(env_key) or "").strip().rstrip("/")
            if host:
                url = host if host.startswith("http") else f"https://{host}"
                if url not in origins:
                    origins.append(url)
    return origins


def _build_engine_options() -> dict:
    # Serverless platforms (Vercel) freeze worker containers; NullPool avoids leaking idle connections
    # against managed PostgreSQL connection limits.
    if os.getenv("VERCEL"):
        return {"poolclass": NullPool}
    return {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }


def _expand_dev_loopback_origins(origins: list[str]) -> list[str]:
    """Allow paired localhost / 127.0.0.1 origins during local development."""
    expanded = list(origins)
    for origin in origins:
        if "://localhost:" in origin or origin.endswith("://localhost"):
            alt = origin.replace("://localhost", "://127.0.0.1", 1)
            if alt not in expanded:
                expanded.append(alt)
        elif "://127.0.0.1:" in origin or origin.endswith("://127.0.0.1"):
            alt = origin.replace("://127.0.0.1", "://localhost", 1)
            if alt not in expanded:
                expanded.append(alt)
    return expanded


def normalize_database_url(
    raw_url: str | None,
    default: str = "postgresql+psycopg://localhost:5432/cin_checker",
) -> str:
    """Normalize PostgreSQL URLs for Psycopg 3 and enforce SSL on remote external PG hosts."""
    value = (raw_url or "").strip()
    if not value:
        return default
    lowered = value.lower()
    if lowered.startswith("postgres://"):
        value = "postgresql+psycopg://" + value[len("postgres://") :]
    elif lowered.startswith("postgresql://"):
        value = "postgresql+psycopg://" + value[len("postgresql://") :]

    lowered = value.lower()
    if lowered.startswith("postgresql+psycopg://") and "sslmode=" not in lowered:
        host = (urlparse(value).hostname or "").lower()
        # Require TLS on public external PostgreSQL FQDNs (e.g., *.render.com) when sslmode is omitted,
        # while keeping localhost / loopback / single-label internal VPC hostnames unchanged.
        is_local_or_internal = (
            not host
            or host in {"localhost", "127.0.0.1", "::1"}
            or "." not in host
        )
        if not is_local_or_internal:
            sep = "&" if "?" in value else "?"
            value = f"{value}{sep}sslmode=require"
    return value


class BaseConfig:
    """Base application configuration loaded from environment variables."""

    SECRET_KEY = os.getenv("SECRET_KEY") or os.urandom(32).hex()
    SQLALCHEMY_DATABASE_URI = normalize_database_url(
        os.getenv("DATABASE_URL"),
        default="postgresql+psycopg://localhost:5432/cin_checker",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = _build_engine_options()
    CORS_ORIGINS = _parse_origins(os.getenv("FRONTEND_URL"))
    MAX_BULK_IDENTIFIERS = 500
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
    PROPAGATE_EXCEPTIONS = False
    DATA_GOV_API_KEY = os.getenv("DATA_GOV_API_KEY", "")
    DATA_GOV_API_BASE_URL = os.getenv(
        "DATA_GOV_API_BASE_URL",
        "https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a",
    )
    DATA_GOV_BATCH_SIZE = max(1, min(_parse_int_env("DATA_GOV_BATCH_SIZE", 100), 500))
    DATA_GOV_MAX_BATCH_SIZE = 500
    DATA_GOV_REQUEST_TIMEOUT = max(10, _parse_int_env("DATA_GOV_REQUEST_TIMEOUT", 60))
    DATA_GOV_MAX_RETRIES = max(1, _parse_int_env("DATA_GOV_MAX_RETRIES", 4))
    DATA_GOV_PAGE_DELAY_SECONDS = float(os.getenv("DATA_GOV_PAGE_DELAY_SECONDS") or "0.25")
    COMPANY_BULK_IMPORT_ENABLED = os.getenv("COMPANY_BULK_IMPORT_ENABLED", "false").strip().lower() == "true"
    DATA_GOV_LIVE_LOOKUP_TIMEOUT = max(5, _parse_int_env("DATA_GOV_LIVE_LOOKUP_TIMEOUT", 15))
    DATA_GOV_LIVE_LOOKUP_RETRIES = max(1, _parse_int_env("DATA_GOV_LIVE_LOOKUP_RETRIES", 3))
    DATA_GOV_MIN_INTERVAL_SECONDS = float(os.getenv("DATA_GOV_MIN_INTERVAL_SECONDS") or "0.15")
    BULK_VALIDATE_LIVE_CIN_LIMIT = max(1, _parse_int_env("BULK_VALIDATE_LIVE_CIN_LIMIT", 25))
    ADMIN_IMPORT_TOKEN = os.getenv("ADMIN_IMPORT_TOKEN", "")
    MAX_UPLOAD_FILE_BYTES = _parse_int_env("MAX_UPLOAD_FILE_BYTES", 25 * 1024 * 1024)  # 25 MB
    MAX_CONTENT_LENGTH = _parse_int_env("MAX_CONTENT_LENGTH", 26 * 1024 * 1024)  # 26 MB multipart headroom
    MAX_UPLOAD_ROWS = _parse_int_env("MAX_UPLOAD_ROWS", 100000)


class DevelopmentConfig(BaseConfig):
    DEBUG = True
    CORS_ORIGINS = _expand_dev_loopback_origins(BaseConfig.CORS_ORIGINS)


class ProductionConfig(BaseConfig):
    DEBUG = False
    TESTING = False


class TestingConfig(BaseConfig):
    TESTING = True
    DEBUG = False
    SQLALCHEMY_DATABASE_URI = normalize_database_url(
        os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL"),
        default="postgresql+psycopg://localhost:5432/cin_checker_test",
    )


CONFIG_BY_NAME = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}
