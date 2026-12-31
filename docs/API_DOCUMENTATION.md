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

- **`GET /api/v1/llps`**: Paginated LLP listing with search & filters (`page`, `per_page`, `q`, `status`, `state`).
- **`GET /api/v1/llps/export`**: Downloads filtered LLP records from PostgreSQL as formula-safe CSV.
- **`GET /api/v1/llps/<llpin>`**: Validates/normalizes LLPIN (`AAA-1234`) and returns LLP record (`200` if `FOUND`, `404` if `NOT_FOUND`).

---

## 5. Dashboard Statistics

**`GET /api/v1/stats`**

Returns live PostgreSQL-derived counts and distributions:
- `total_companies`, `total_llps`, `total_records`
- `active_companies`, `inactive_or_other_companies`
- `company_status_distribution`, `llp_status_distribution`
- `company_categories`, `company_classes`, `state_distribution`
- `data_sources`, `recent_imports`, `import_summary`, `last_import`, `last_import_date`
- `dataset_coverage_note`

---

## 6. Dataset Sources, Import History & Admin Import Endpoints

- **`GET /api/v1/sources`**: Lists all `data_sources` with `company_count` and `llp_count`.
- **`GET /api/v1/imports`**: Paginated `dataset_imports` history (`page`, `per_page`).
- **`GET /api/v1/imports/<id>`**: Detailed import record including `error_summary`.

### Protected Administrative Import Endpoints

Protected by `require_admin_access`:
- When `ADMIN_IMPORT_TOKEN` is configured, requires header `X-Admin-Token: <token>` (or `Authorization: Bearer <token>`).
- When `ADMIN_IMPORT_TOKEN` is blank: blocked (`403`) in production; restricted to localhost loopback in development.

1. **`POST /api/v1/import/company-master`**
   - Body: `{ "limit": 10, "page_size": 10, "offset": 0 }` (`limit` and `page_size` capped at `1..100`).
   - Fetches from `data.gov.in` using server-side `DATA_GOV_API_KEY` + `User-Agent: CIN-LLPIN-Checker/1.0`, normalizes all 16 fields, deduplicates, upserts by CIN, and records a `DatasetImport` log.
2. **`POST /api/v1/import/companies/upload`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, max 5 MB, max 5,000 rows).
3. **`POST /api/v1/import/llps/upload`**
   - Multipart form upload (`file`: `.csv` or `.xlsx`, max 5 MB, max 5,000 rows) for MCA CDM / manual LLP datasets.
