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
    max_retries: int = 3,
    timeout: int = 25,
) -> dict[str, Any]:
    """Fetch a single paginated slice of RoC company master data from data.gov.in."""
    api_key = (current_app.config.get("DATA_GOV_API_KEY") or "").strip()
    base_url = (current_app.config.get("DATA_GOV_API_BASE_URL") or "").strip()

    if not api_key or not base_url:
        raise DataGovApiError(
            "DATA_GOV_API_KEY and DATA_GOV_API_BASE_URL must be configured on the server.",
            status_code=500,
        )

    params = {
        "api-key": api_key,
        "format": "json",
        "limit": max(1, min(int(limit), 100)),
        "offset": max(0, int(offset)),
    }
    headers = {
        "Accept": "application/json",
        "User-Agent": DEFAULT_USER_AGENT,
    }

    last_error = "Failed to communicate with data.gov.in API."
    last_status = 502

    for attempt in range(max_retries):
        try:
            response = requests.get(
                base_url,
                params=params,
                headers=headers,
                timeout=timeout,
            )
        except requests.exceptions.Timeout:
            last_error = "Timed out waiting for data.gov.in API response."
            last_status = 504
        except requests.exceptions.RequestException as exc:
            last_error = f"Network error calling data.gov.in API: {sanitize_secret(str(exc), api_key)}"
            last_status = 502
        else:
            if response.status_code == 429 or response.status_code >= 500:
                retry_after = response.headers.get("Retry-After")
                delay = float(retry_after) if retry_after and retry_after.isdigit() else float(2**attempt)
                last_error = f"data.gov.in API temporarily returned HTTP {response.status_code}."
                last_status = response.status_code
                if attempt < max_retries - 1:
                    time.sleep(min(delay, 5.0))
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

            return {
                "records": payload["records"],
                "count": payload.get("count", len(payload["records"])),
                "total": payload.get("total"),
                "updated_date": payload.get("updated_date"),
                "title": payload.get("title"),
                "status": payload.get("status"),
            }

        if attempt < max_retries - 1:
            time.sleep(min(float(2**attempt), 4.0))

    raise DataGovApiError(last_error, status_code=last_status)
