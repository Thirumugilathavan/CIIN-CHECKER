"""Connectivity verification script for the data.gov.in Company Master Data API.

Reads DATA_GOV_API_KEY and DATA_GOV_API_BASE_URL from backend/.env via python-dotenv,
issues a single minimal request (limit=1, offset=0), and prints non-sensitive
connectivity metadata and field names without exposing credentials or record values.
"""

from __future__ import annotations

import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit, urlunsplit

from dotenv import load_dotenv
import requests


def _sanitize_text(text: str, secret: str | None) -> str:
    """Remove any API key occurrences or query-string api-key tokens from output."""
    cleaned = text
    if secret:
        cleaned = cleaned.replace(secret, "[REDACTED]")
    cleaned = re.sub(r"(api-key=)[^&\s]+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    return cleaned


def _strip_query(url: str) -> str:
    """Return base URL without query string or fragment for safe logging."""
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))


def verify_api_connection() -> int:
    env_path = Path(__file__).resolve().parent / ".env"
    load_dotenv(env_path)

    api_key = (os.getenv("DATA_GOV_API_KEY") or "").strip()
    base_url = (os.getenv("DATA_GOV_API_BASE_URL") or "").strip()

    missing = []
    if not api_key:
        missing.append("DATA_GOV_API_KEY")
    if not base_url:
        missing.append("DATA_GOV_API_BASE_URL")

    if missing:
        print(f"Configuration error: missing required environment variable(s): {', '.join(missing)}")
        return 1

    safe_endpoint = _strip_query(base_url)
    params = {
        "api-key": api_key,
        "format": "json",
        "limit": 1,
        "offset": 0,
    }

    print(f"Target Endpoint: {safe_endpoint}")

    try:
        response = requests.get(
            base_url,
            params=params,
            headers={
                "Accept": "application/json",
                # api.data.gov.in silently drops/tarpits requests using the default python-requests UA
                "User-Agent": "CIN-LLPIN-Checker/1.0",
            },
            timeout=20,
        )
    except requests.exceptions.Timeout:
        print("Request failed: timed out after 20 seconds while waiting for data.gov.in.")
        return 1
    except requests.exceptions.ConnectionError as exc:
        print(f"Connection error: {_sanitize_text(str(exc), api_key)}")
        return 1
    except requests.exceptions.RequestException as exc:
        print(f"Request error ({type(exc).__name__}): {_sanitize_text(str(exc), api_key)}")
        return 1

    print(f"HTTP Status: {response.status_code}")

    try:
        payload = response.json()
    except ValueError:
        print("JSON Error: Response body is not valid JSON.")
        return 1

    if not isinstance(payload, dict):
        print(f"Unexpected JSON root type: {type(payload).__name__} (expected object).")
        return 1

    api_status = payload.get("status", "Not provided")
    api_message = payload.get("message")
    total_count = payload.get("total")
    if total_count is None:
        total_count = payload.get("count")

    print(f"API Status: {api_status}")
    if api_message is not None:
        print(f"API Message: {_sanitize_text(str(api_message), api_key)}")
    print(f"Top-Level Keys: {sorted(payload.keys())}")

    if response.status_code >= 400:
        print(f"HTTP Error: Server returned status {response.status_code}.")
        return 1

    has_records = "records" in payload and isinstance(payload["records"], list)
    print(f"Contains 'records' list: {has_records}")

    if not has_records:
        print("Error: Response JSON does not contain a 'records' list.")
        return 1

    records = payload["records"]
    print(f"Returned Record Count: {len(records)}")
    if total_count is not None:
        print(f"Total Count Provided: {total_count}")
    else:
        print("Total Count Provided: Not provided")

    if records and isinstance(records[0], dict):
        print(f"First Record Field Names ({len(records[0])} fields): {list(records[0].keys())}")
    elif records:
        print(f"First Record Type: {type(records[0]).__name__} (no dict keys)")
    else:
        print("First Record Field Names: None (0 records returned)")

    return 0


if __name__ == "__main__":
    sys.exit(verify_api_connection())
