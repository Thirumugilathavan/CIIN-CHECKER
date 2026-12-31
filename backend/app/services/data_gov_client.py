"""Client for the official data.gov.in RoC Company Master Data API.

Handles explicit User-Agent headers (required by api.data.gov.in gateway),
timeouts, transient retries, HTTP 429 rate-limit backoff, and secret redaction.
"""

from __future__ import annotations

import re
import time
from typing import Any

from flask import current_app
import requests

DEFAULT_USER_AGENT = "CIN-LLPIN-Checker/1.0"
DATA_COVERAGE_NOTE = (
    "Source portal notes baseline RoC master-data coverage up to 3 November 2023 "
    "(check API updated_date and local sync timestamps for latest snapshot status)."
)


class DataGovApiError(Exception):
    """Safe exception for data.gov.in API failures without leaking credentials."""

    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def sanitize_secret(text: str, secret: str | None) -> str:
    cleaned = text or ""
    if secret:
        cleaned = cleaned.replace(secret, "[REDACTED]")
    cleaned = re.sub(r"(api-key=)[^&\s]+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    return cleaned


def fetch_company_master_page(
    *,
    limit: int = 100,
    offset: int = 0,
    max_retries: int | None = None,
    timeout: int | None = None,
    backoff_base: float | None = None,
) -> dict[str, Any]:
    """Fetch a single paginated slice of RoC company master data from data.gov.in."""
    api_key = (current_app.config.get("DATA_GOV_API_KEY") or "").strip()
    base_url = (current_app.config.get("DATA_GOV_API_BASE_URL") or "").strip()
    max_batch_size = int(current_app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    retries = (
        int(max_retries)
        if max_retries is not None
        else int(current_app.config.get("DATA_GOV_MAX_RETRIES", 4))
    )
    retries = max(1, retries)
    req_timeout = (
        int(timeout)
        if timeout is not None
        else int(current_app.config.get("DATA_GOV_REQUEST_TIMEOUT", 60))
    )
    base_delay = float(backoff_base if backoff_base is not None else 2.0)

    if not api_key or not base_url:
        raise DataGovApiError(
            "DATA_GOV_API_KEY and DATA_GOV_API_BASE_URL must be configured on the server.",
            status_code=500,
        )

    safe_limit = max(1, min(int(limit), max_batch_size))
    safe_offset = max(0, int(offset))
    params = {
        "api-key": api_key,
        "format": "json",
        "limit": safe_limit,
        "offset": safe_offset,
    }
    headers = {
        "Accept": "application/json",
        "User-Agent": DEFAULT_USER_AGENT,
    }

    last_error = "Failed to communicate with data.gov.in API."
    last_status = 502

    for attempt in range(retries):
        t0 = time.monotonic()
        try:
            response = requests.get(
                base_url,
                params=params,
                headers=headers,
                timeout=req_timeout,
            )
        except requests.exceptions.Timeout:
            last_error = f"Timed out waiting for data.gov.in API response (limit={safe_limit}, offset={safe_offset})."
            last_status = 504
        except requests.exceptions.RequestException as exc:
            last_error = (
                f"Network error calling data.gov.in API at offset={safe_offset}: "
                f"{sanitize_secret(str(exc), api_key)}"
            )
            last_status = 502
        else:
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            if response.status_code == 429 or response.status_code >= 500:
                retry_after = response.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    delay = float(retry_after)
                else:
                    delay = base_delay * (2**attempt)
                last_error = (
                    f"data.gov.in API temporarily returned HTTP {response.status_code} "
                    f"(offset={safe_offset}, limit={safe_limit})."
                )
                last_status = response.status_code
                if attempt < retries - 1:
                    if delay > 0:
                        time.sleep(min(delay, 30.0))
                    continue
                raise DataGovApiError(last_error, status_code=last_status)

            if response.status_code >= 400:
                raise DataGovApiError(
                    f"data.gov.in API rejected request with HTTP {response.status_code}.",
                    status_code=response.status_code,
                )

            try:
                payload = response.json()
            except ValueError as exc:
                raise DataGovApiError(
                    "data.gov.in API returned invalid JSON.",
                    status_code=502,
                ) from exc

            if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
                raise DataGovApiError(
                    "data.gov.in API response missing expected 'records' array.",
                    status_code=502,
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
            delay = base_delay * (2**attempt)
            if delay > 0:
                time.sleep(min(delay, 30.0))

    raise DataGovApiError(last_error, status_code=last_status)


def test_data_gov_connection() -> dict[str, Any]:
    """Perform a single-record connectivity check against data.gov.in without exposing secrets."""
    result = fetch_company_master_page(limit=1, offset=0, max_retries=1, timeout=20, backoff_base=0.0)
    total_available = result.get("total")
    default_batch = int(current_app.config.get("DATA_GOV_BATCH_SIZE", 100))
    max_batch = int(current_app.config.get("DATA_GOV_MAX_BATCH_SIZE", 500))
    # Empirical throughput observed during audit: ~11 records/sec over paginated JSON API (~15s/100 rows)
    estimated_hours = round((int(total_available) / 11.0) / 3600.0, 1) if total_available else None
    return {
        "connected": True,
        "api_status": result.get("status") or "ok",
        "title": result.get("title"),
        "total_available": total_available,
        "updated_date": result.get("updated_date"),
        "returned_count": len(result.get("records", [])),
        "latency_ms": result.get("elapsed_ms"),
        "rate_limit_headers": result.get("rate_limit_headers", {}),
        "recommended_batch_size": default_batch,
        "max_batch_size": max_batch,
        "estimated_full_runtime_hours": estimated_hours,
        "coverage_note": DATA_COVERAGE_NOTE,
    }
