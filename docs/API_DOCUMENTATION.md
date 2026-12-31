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

Validates mixed CIN/LLPIN/unknown inputs and runs batched `IN` queries against `companies` and `llps`.

### Request
```json
{
  "identifiers": ["U27900GJ2025PTC166696", "AAA-1234", "INVALID123"]
}
```

### Statuses Returned per Item
- `validation_status`: `VALID_FORMAT` | `INVALID_FORMAT` | `UNKNOWN_IDENTIFIER`
- `database_status`: `FOUND` | `NOT_FOUND` | `NOT_CHECKED`
- When `NOT_FOUND`, `message` is `"No matching record found in the currently available dataset."`

---

## 3. Companies Endpoints

- **`GET /api/v1/companies`**: Paginated company listing with search & filters (`page`, `per_page`, `q`, `status`, `state`, `category`, `company_class`).
- **`GET /api/v1/companies/export`**: Downloads filtered company records from PostgreSQL as formula-safe CSV.
- **`GET /api/v1/companies/<cin>`**: Validates CIN format (`400` on invalid syntax) and returns full company record (`200` if `FOUND`, `404` if `NOT_FOUND`).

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

## 6. Dataset Sources, Import History & Admin Import Endpoints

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
   - Verifies live `data.gov.in` connectivity, returns `total_available` (`3,738,721`), `updated_date`, `latency_ms`, `recommended_batch_size`, and coverage disclaimer without exposing credentials.
2. **`POST /api/v1/import/company-master/start`**
   - Starts a durable resumable background worker (`202 Accepted`). Body: `{ "batch_size": 100, "limit": 200, "offset": 0, "resume_from_last": false }` (`batch_size` `1..500`; omit `limit` for full dataset sync). Prevents simultaneous conflicting jobs (`409 IMPORT_ALREADY_RUNNING`).
3. **`POST /api/v1/import/company-master/pause`**
   - Signals active job to pause cleanly after committing its current batch, preserving `current_offset`.
4. **`POST /api/v1/import/company-master/resume`**
   - Resumes a `PAUSED`, `INTERRUPTED`, `PARTIAL`, `FAILED`, or `CANCELLED` job directly from its checkpointed `current_offset` (`202 Accepted`).
5. **`POST /api/v1/import/company-master/cancel`**
   - Safely cancels a running or paused job after committing any completed batch, retaining all imported rows.
6. **`POST /api/v1/import/company-master/retry-failed`**
   - Replays any `failed_offsets` recorded on a partial/interrupted job (`202 Accepted`).
7. **`POST /api/v1/import/company-master`**
   - Controlled synchronous import. Body: `{ "limit": 10, "page_size": 10, "offset": 0 }` (`limit` and `page_size` capped at `1..100`).
8. **`POST /api/v1/import/preview`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, `dataset_kind`: `llp` | `company`). Returns `headers`, first 5 `sample_rows`, `total_rows`, `auto_mapping`, and `target_fields` for manual column mapping review before import.
9. **`POST /api/v1/import/companies/upload`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, optional `column_mapping` JSON string; default max `25 MB` / `MAX_UPLOAD_FILE_BYTES`, max `100,000` rows / `MAX_UPLOAD_ROWS`).
10. **`POST /api/v1/import/llps/upload`**
    - Multipart form upload (`file`: `.csv` or `.xlsx`, optional `column_mapping` JSON string; default max `25 MB` / `MAX_UPLOAD_FILE_BYTES`, max `100,000` rows / `MAX_UPLOAD_ROWS`) for MCA CDM / manual LLP datasets. Performs non-destructive upserts and preserves existing valid DB fields.
