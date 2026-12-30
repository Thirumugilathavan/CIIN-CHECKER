import os
from dotenv import load_dotenv

load_dotenv()


def _parse_int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _parse_origins(raw: str | None) -> list[str]:
    if not raw:
        return ["http://localhost:5173", "http://127.0.0.1:5173"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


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


class BaseConfig:
    """Base application configuration loaded from environment variables."""

    SECRET_KEY = os.getenv("SECRET_KEY") or os.urandom(32).hex()
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://localhost:5432/cin_checker",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    CORS_ORIGINS = _parse_origins(os.getenv("FRONTEND_URL"))
    MAX_CONTENT_LENGTH = _parse_int_env("MAX_CONTENT_LENGTH", 1024 * 1024)  # 1 MB
    MAX_BULK_IDENTIFIERS = 500
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
    PROPAGATE_EXCEPTIONS = False


class DevelopmentConfig(BaseConfig):
    DEBUG = True
    CORS_ORIGINS = _expand_dev_loopback_origins(BaseConfig.CORS_ORIGINS)


class ProductionConfig(BaseConfig):
    DEBUG = False
    TESTING = False


class TestingConfig(BaseConfig):
    TESTING = True
    DEBUG = False
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "TEST_DATABASE_URL",
        os.getenv("DATABASE_URL", "postgresql+psycopg://localhost:5432/cin_checker_test"),
    )


CONFIG_BY_NAME = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}
