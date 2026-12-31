# REST API Documentation

Base URL (local development): `http://localhost:5000/api/v1`

All JSON endpoints accept/return `application/json` (except CSV exports returning `text/csv; charset=utf-8` and multipart file uploads). Stack traces and credentials are never exposed in responses.

---

## 1. Health Check

**`GET /api/v1/health`**

Verifies Flask API availability, PostgreSQL connectivity (`SELECT current_database()`), `DATA_GOV_API_KEY` presence, and admin import guard mode.

- **200 OK**:
```json
{
  "status": "success",
  "backend": "running",
  "database": "connected",
  "database_name": "cin_checker",
  "api_readiness": {
    "data_gov_configured": true,
    "admin_token_required": false,
    "auth_mode": "development_loopback_only"
  }
}
```
- **503 Service Unavailable** when PostgreSQL is disconnected.

---

## 2. Bulk Identifier Validation

**`POST /api/v1/validate`** (Max **500** identifiers per request)

Validates mixed CIN/LLPIN/unknown inputs, deduplicates live company lookups concurrently (up to `BULK_VALIDATE_LIVE_CIN_LIMIT=25` unique CINs per request via `ThreadPoolExecutor` against `data.gov.in`, falling back to local snapshot rows on outage), and queries local PostgreSQL `llps` records for LLPINs.

### Request
```json
{
  "identifiers": ["L17110MH1973PLC019786", "AAY-4691", "INVALID123"]
}
```

### Statuses Returned per Item
- `validation_status`: `VALID_FORMAT` | `INVALID_FORMAT` | `UNKNOWN_IDENTIFIER`
- `verification_status`: `RECORD_FOUND` | `NAME_UNAVAILABLE` | `NO_MATCH` | `INVALID_INPUT` | `LOOKUP_FAILED`
- `entity_name_missing`: boolean (`true` when the record matched in PostgreSQL/API but source name is `NULL`/blank, e.g., `AAY-4691`)
- `database_status`: `FOUND` | `NOT_FOUND` | `NOT_CHECKED` | `API_ERROR`
- `error_type` (on `API_ERROR` / upstream failure): `API_TIMEOUT` | `RATE_LIMITED` | `UNEXPECTED_API_RESPONSE` | `API_UNAVAILABLE` | `API_CONFIG_ERROR`
- When `NOT_FOUND` on CIN, `message` notes no match was found in the `data.gov.in` snapshot without claiming non-existence on live MCA portals.

---

## 3. Companies Endpoints (Live API Lookup + Preserved Fallback)

- **`GET /api/v1/companies/<cin>`**:
  1. Validates CIN format locally (`400 INVALID_IDENTIFIER` on syntax error).
  2. Queries `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` live via exact uppercase `filters[CIN]=<CIN>` without persisting results to PostgreSQL (`200 FOUND` with `lookup_source: "DATA_GOV_LIVE_API"`, `is_live_api: true`, `404 NOT_FOUND` if the API returned zero matches).
  3. Only if `data.gov.in` times out or fails (`DataGovApiError`), falls back read-only to preserved PostgreSQL `companies` rows (`200 FOUND` with `lookup_source: "LOCAL_FALLBACK"`, `is_fallback: true`) or returns `503` / `504 DATA_GOV_API_UNAVAILABLE` (`database_status: "API_ERROR"`).
- **`GET /api/v1/companies`**: Paginated read-only listing of preserved local company snapshot records (`page`, `per_page`, `q`, `status`, `state`, `category`, `company_class`).
- **`GET /api/v1/companies/export`**: Downloads preserved local company snapshot records as formula-safe CSV.

---

## 4. LLPs Endpoints

- **`GET /api/v1/llps`**: Paginated LLP listing with search & filters (`page`, `per_page`, `q`, `status`, `state`, `district`).
- **`GET /api/v1/llps/export`**: Downloads filtered LLP records from PostgreSQL as formula-safe CSV (includes `District` and `Industrial Classification`).
- **`GET /api/v1/llps/<llpin>`**: Validates/normalizes LLPIN (`AAA-1234`) and returns LLP record (`200` if `FOUND`, `404` if `NOT_FOUND`).

---

## 5. Dashboard Statistics

**`GET /api/v1/stats`**

Returns live PostgreSQL-derived counts and distributions:
- `total_companies`, `total_llps`, `total_records`
- `active_companies`, `inactive_or_other_companies`
- `active_llps`, `inactive_or_other_llps`
- `company_status_distribution`, `llp_status_distribution`
- `company_categories`, `company_classes`, `state_distribution`, `company_roc_distribution`
- `llp_state_distribution`, `llp_roc_distribution`
- `data_sources`, `recent_imports`, `import_summary`, `last_import`, `last_import_date`
- `dataset_coverage_note`

---

## 6. Backend Administrative Endpoints (Dataset Sources & Import Operations)

> Note: Administrative dataset management and diagnostics are intentionally kept out of the public React web frontend (`/`, `/guide`) and retained strictly as protected backend API endpoints.

- **`GET /api/v1/sources`**: Lists all `data_sources` with `company_count` and `llp_count`.
- **`GET /api/v1/imports`**: Paginated `dataset_imports` history (`page`, `per_page`), including `rejected_count`, `progress_percent`, `current_offset`, and `failed_batches_count`.
- **`GET /api/v1/imports/<id>`**: Detailed import record including `error_summary` and `rejected_count`.
- **`GET /api/v1/imports/<id>/batches`**: Paginated batch-level execution telemetry (`batch_number`, `offset`, `batch_limit`, `records_fetched`, `inserted_records`, `updated_records`, `skipped_records`, `failed_records`, `status`, `duration_ms`).
- **`GET /api/v1/imports/<id>/errors/export`**: Downloads failed/rejected rows for an import run as formula-safe CSV (`row_number`, `identifier`, `error`, `raw_data`).
- **`GET /api/v1/import/company-master/status`**: Returns active/latest `BACKGROUND_API` company sync job status, progress percentage, offset checkpoint, worker state, and last 15 batches.

### Protected Administrative Import Endpoints

Protected by `require_admin_access`:
- When `ADMIN_IMPORT_TOKEN` is configured, requires header `X-Admin-Token: <token>` (or `Authorization: Bearer <token>`).
- When `ADMIN_IMPORT_TOKEN` is blank: blocked (`403`) in production; restricted to localhost loopback in development.

1. **`GET /api/v1/import/company-master/test`**
   - Verifies live `data.gov.in` connectivity, returns `total_available` (`3,738,721`), `updated_date`, `latency_ms`, `cin_lookup_mode: "LIVE_DATA_GOV_API"`, `bulk_import_enabled: false`, and coverage disclaimer without exposing credentials.
2. **Bulk Company Sync Endpoints (`403 BULK_CIN_IMPORT_DISABLED` by default when `COMPANY_BULK_IMPORT_ENABLED=false`)**
   - `POST /api/v1/import/company-master`, `POST /api/v1/import/company-master/start`, `/resume`, and `/retry-failed` are disabled by default to prevent accidental bulk downloading of millions of CIN records. `POST /api/v1/import/company-master/pause` and `/cancel` remain enabled to safely stop any job.
3. **`POST /api/v1/import/preview`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, `dataset_kind`: `llp` | `company`). Returns `headers`, first 5 `sample_rows`, `total_rows`, `auto_mapping`, and `target_fields` for manual column mapping review before import.
4. **`POST /api/v1/import/llps/upload`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, optional `column_mapping` JSON string; default max `25 MB` / `MAX_UPLOAD_FILE_BYTES`, max `100,000` rows / `MAX_UPLOAD_ROWS`) for MCA CDM / manual LLP datasets. Performs non-destructive upserts into PostgreSQL `llps` and preserves existing valid DB fields.
