"""Client for the official data.gov.in RoC Company Master Data API.

Provides live single-CIN lookup via `filters[CIN]`, API connectivity diagnostics,
explicit User-Agent headers (required by api.data.gov.in), rate throttling,
timeouts, exponential backoff retries, and strict API key redaction.
"""

from __future__ import annotations

import re
import threading
import time
from typing import Any

from flask import current_app
import requests
from requests.adapters import HTTPAdapter

DEFAULT_USER_AGENT = "CIN-LLPIN-Checker/1.0"
DATA_COVERAGE_NOTE = (
    "data.gov.in RoC Company Master Data portal notes baseline coverage through 3 November 2023 "
    "(alongside periodic dataset refreshes); treat live API responses as official open-data snapshots rather than a real-time MCA registry."
)

_DEFAULT_REQUESTS_GET = requests.get
_throttle_lock = threading.Lock()
_next_request_at = 0.0
_session_lock = threading.Lock()
_http_session: requests.Session | None = None


def _get_http_session() -> requests.Session:
    global _http_session
    with _session_lock:
        if _http_session is None:
            session = requests.Session()
            adapter = HTTPAdapter(pool_connections=12, pool_maxsize=12)
            session.mount("https://", adapter)
            session.mount("http://", adapter)
            _http_session = session
        return _http_session


class DataGovApiError(Exception):
    """Safe exception for data.gov.in API failures without leaking credentials."""

    def __init__(self, message: str, status_code: int | None = None, error_code: str | None = None):
        super().__init__(message)
        self.status_code = status_code
        if error_code is None:
            if status_code == 504:
                error_code = "API_TIMEOUT"
            elif status_code == 429:
                error_code = "RATE_LIMITED"
            else:
                error_code = "API_UNAVAILABLE"
        self.error_code = error_code


def sanitize_secret(text: str, secret: str | None) -> str:
    cleaned = text or ""
    if secret:
        cleaned = cleaned.replace(secret, "[REDACTED]")
    cleaned = re.sub(r"(api-key=)[^&\s]+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    return cleaned


def _apply_rate_throttle(min_interval: float) -> None:
    global _next_request_at
    if min_interval <= 0:
        return
    with _throttle_lock:
        now = time.monotonic()
        scheduled = max(now, _next_request_at)
        wait_for = min(scheduled - now, 2.0)
        _next_request_at = min(scheduled, now + 2.0) + min_interval
    if wait_for > 0:
        time.sleep(wait_for)


def _request_data_gov(
    *,
    query_params: dict[str, Any],
    retries: int,
    timeout: int,
    backoff_base: float,
    context_label: str,
) -> dict[str, Any]:
    """Execute an HTTP GET request to data.gov.in with throttling, retries, backoff, and secret redaction."""
    api_key = (current_app.config.get("DATA_GOV_API_KEY") or "").strip()
    base_url = (current_app.config.get("DATA_GOV_API_BASE_URL") or "").strip()

    if not api_key or not base_url:
        raise DataGovApiError(
            "DATA_GOV_API_KEY and DATA_GOV_API_BASE_URL must be configured on the server.",
            status_code=500,
            error_code="API_CONFIG_ERROR",
        )

    min_interval = float(current_app.config.get("DATA_GOV_MIN_INTERVAL_SECONDS", 0.15))
    params = {"api-key": api_key, "format": "json", **query_params}
    headers = {
        "Accept": "application/json",
        "User-Agent": DEFAULT_USER_AGENT,
    }

    last_error = "We couldn't retrieve the company information right now. Please try again shortly."
    last_status = 502
    last_error_code = "API_UNAVAILABLE"

    for attempt in range(max(1, retries)):
        _apply_rate_throttle(min_interval)
        t0 = time.monotonic()
        try:
            http_get = (
                _get_http_session().get
                if requests.get is _DEFAULT_REQUESTS_GET
                else requests.get
            )
            response = http_get(
                base_url,
                params=params,
                headers=headers,
                timeout=timeout,
            )
        except requests.exceptions.Timeout:
            last_error = "The official verification service timed out. Please try again shortly."
            last_status = 504
            last_error_code = "API_TIMEOUT"
        except requests.exceptions.RequestException as exc:
            last_error = (
                f"Unable to reach data.gov.in API ({context_label}): "
                f"{sanitize_secret(str(exc), api_key)}"
            )
            last_status = 502
            last_error_code = "API_UNAVAILABLE"
        else:
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            if response.status_code == 429 or response.status_code >= 500:
                retry_after = response.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    delay = float(retry_after)
                else:
                    delay = backoff_base * (2**attempt)
                if response.status_code == 429:
                    last_error = "Official data service rate limit reached. Please wait briefly and retry."
                    last_error_code = "RATE_LIMITED"
                else:
                    last_error = (
                        f"Official data.gov.in API temporarily returned HTTP {response.status_code} ({context_label})."
                    )
                    last_error_code = "API_UNAVAILABLE"
                last_status = response.status_code
                if attempt < retries - 1:
                    if delay > 0:
                        time.sleep(min(delay, 30.0))
                    continue
                raise DataGovApiError(last_error, status_code=last_status, error_code=last_error_code)

            if response.status_code >= 400:
                raise DataGovApiError(
                    f"data.gov.in API rejected request with HTTP {response.status_code}.",
                    status_code=response.status_code,
                    error_code="API_UNAVAILABLE",
                )

            try:
                payload = response.json()
            except ValueError as exc:
                raise DataGovApiError(
                    "Unexpected response received from data.gov.in API.",
                    status_code=502,
                    error_code="UNEXPECTED_API_RESPONSE",
                ) from exc

            if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
                raise DataGovApiError(
                    "Unexpected response format from data.gov.in API.",
                    status_code=502,
                    error_code="UNEXPECTED_API_RESPONSE",
                )

            rate_headers = {
                key: response.headers[key]
                for key in ("X-Ratelimit-Limit", "X-Ratelimit-Remaining", "X-Ratelimit-Reset")
                if key in response.headers
            }
            return {
                "records": payload["records"],
                "count": payload.get("count", len(payload["records"])),
                "total": payload.get("total"),
                "updated_date": payload.get("updated_date"),
                "title": payload.get("title"),
                "status": payload.get("status"),
                "elapsed_ms": elapsed_ms,
                "rate_limit_headers": rate_headers,
            }

        if attempt < retries - 1:
            delay = backoff_base * (2**attempt)
            if delay > 0:
                time.sleep(min(delay, 30.0))

    raise DataGovApiError(last_error, status_code=last_status, error_code=last_error_code)


def fetch_company_by_cin(
    normalized_cin: str,
    *,
    max_retries: int | None = None,
    timeout: int | None = None,
    backoff_base: float | None = None,
) -> dict[str, Any]:
    """Query the live data.gov.in API for a single exact uppercase CIN via filters[CIN]."""
    target_cin = (normalized_cin or "").strip().upper()
    retries = (
        int(max_retries)
        if max_retries is not None
        else int(current_app.config.get("DATA_GOV_LIVE_LOOKUP_RETRIES", 3))
    )
    req_timeout = (
        int(timeout)
        if timeout is not None
        else int(current_app.config.get("DATA_GOV_LIVE_LOOKUP_TIMEOUT", 15))
    )
    base_delay = float(backoff_base if backoff_base is not None else 1.0)

    payload = _request_data_gov(
        query_params={"filters[CIN]": target_cin, "limit": 5},
        retries=retries,
        timeout=req_timeout,
        backoff_base=base_delay,
        context_label=f"CIN={target_cin}",
    )
    matched_record = None
    for row in payload["records"]:
        if isinstance(row, dict) and str(row.get("CIN", "")).strip().upper() == target_cin:
            matched_record = row
            break

    return {
        "matched": matched_record is not None,
        "raw_record": matched_record,
        "updated_date": payload.get("updated_date"),
        "title": payload.get("title"),
        "elapsed_ms": payload.get("elapsed_ms"),
        "coverage_note": DATA_COVERAGE_NOTE,
    }


def fetch_company_master_page(
    *,
    limit: int = 100,
    offset: int = 0,
    max_retries: int | None = None,
    timeout: int | None = None,
    backoff_base: float | None = None,
) -> dict[str, Any]:
    """Fetch a single paginated slice of RoC company master data from data.gov.in."""
    max_batch_size = int(current_app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    retries = (
        int(max_retries)
        if max_retries is not None
        else int(current_app.config.get("DATA_GOV_MAX_RETRIES", 4))
    )
    req_timeout = (
        int(timeout)
        if timeout is not None
        else int(current_app.config.get("DATA_GOV_REQUEST_TIMEOUT", 60))
    )
    base_delay = float(backoff_base if backoff_base is not None else 2.0)

    safe_limit = max(1, min(int(limit), max_batch_size))
    safe_offset = max(0, int(offset))
    return _request_data_gov(
        query_params={"limit": safe_limit, "offset": safe_offset},
        retries=retries,
        timeout=req_timeout,
        backoff_base=base_delay,
        context_label=f"limit={safe_limit}, offset={safe_offset}",
    )


def test_data_gov_connection() -> dict[str, Any]:
    """Perform a lightweight connectivity check against data.gov.in without exposing secrets."""
    result = fetch_company_master_page(limit=1, offset=0, max_retries=1, timeout=20, backoff_base=0.0)
    total_available = result.get("total")
    return {
        "connected": True,
        "api_status": result.get("status") or "ok",
        "title": result.get("title"),
        "total_available": total_available,
        "updated_date": result.get("updated_date"),
        "returned_count": len(result.get("records", [])),
        "latency_ms": result.get("elapsed_ms"),
        "rate_limit_headers": result.get("rate_limit_headers", {}),
        "cin_lookup_mode": "LIVE_DATA_GOV_API",
        "bulk_import_enabled": bool(current_app.config.get("COMPANY_BULK_IMPORT_ENABLED", False)),
        "coverage_note": DATA_COVERAGE_NOTE,
    }
