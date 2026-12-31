# PostgreSQL Database Documentation

**Database Name:** `cin_checker`  
**Driver / ORM / Migrations:** `psycopg` 3 (`postgresql+psycopg`), SQLAlchemy 2, Flask-SQLAlchemy, Flask-Migrate (Alembic)

---

## 1. Alembic Migration History

1. **`0001_initial_schema`** — Creates `data_sources`, `dataset_imports`, `companies`, and `llps` with baseline indexes and foreign keys.
2. **`a3eb37044752`** (`add master data and import tracking fields`) — Adds:
   - `companies`: `registered_office_address`, `indian_foreign_company`, `nic_code`, `industrial_classification`, `raw_source_data` + indexes on `company_category`, `company_class`, `nic_code`, `state_code`, and unique index `ix_companies_cin`.
   - `llps`: `registered_office_address`, `obligation_of_contribution`, `number_of_partners`, `number_of_designated_partners`, `industrial_activity`, `raw_source_data`, and unique index `ix_llps_llpin`.
   - `dataset_imports`: `import_type`, `started_at`, `completed_at`, `skipped_records`, `error_summary`.
3. **`5abcde9f7356`** (`add llp district and import rejected report`) — Adds:
   - `llps`: `district` (`VARCHAR(100)`, indexed `ix_llps_district`) and index `ix_llps_roc_code`.
   - `dataset_imports`: `rejected_rows` (`JSON`, storing structured rejected-row details for downloadable error CSVs).
4. **`02c2d031952e`** (`add durable company import job and batch tracking`) — Adds:
   - `dataset_imports`: `job_mode`, `start_offset`, `current_offset`, `target_limit`, `batch_size`, `api_total_records`, `api_updated_date`, `pages_processed`, `last_successful_batch_at`, `heartbeat_at`, `last_error`, `failed_offsets`, `pause_requested`, `cancel_requested` + index `ix_dataset_imports_status`.
   - `dataset_import_batches`: per-batch SQL telemetry (`import_id` FK ON DELETE CASCADE, `batch_number`, `offset`, `batch_limit`, `records_fetched`, `inserted_records`, `updated_records`, `skipped_records`, `failed_records`, `status`, `error_message`, `duration_ms`).
   - `companies`: indexes `ix_companies_roc_code` and `ix_companies_incorporation_date`.

All DDL is mirrored in [`database/schema.sql`](../database/schema.sql).

---

## 2. Tables & Key Constraints

- **`data_sources`**: Stores API and uploaded file provenance (`source_name`, `source_type`, `source_url`, `description`, `last_synced_at`, `created_at`).
- **`dataset_imports`**: Logs every API sync, resumable background sync job checkpoint, and CSV/XLSX upload (`dataset_name`, `import_type`, `job_mode`, `filename`, `start_offset`, `current_offset`, `target_limit`, `batch_size`, `api_total_records`, `pages_processed`, `started_at`, `completed_at`, `last_successful_batch_at`, `total_records`, `inserted_records`, `updated_records`, `skipped_records`, `failed_records`, `status`, `last_error`, `error_summary`, `rejected_rows`, `failed_offsets`, `source_id` FK).
- **`dataset_import_batches`**: Records immutable batch execution metrics and failures per offset slice for auditability and failed-batch retry.
- **`companies`**: Stores 21-char unique `cin` plus 16 official `data.gov.in` RoC Master Data fields. Under the active live CIN lookup policy (`COMPANY_BULK_IMPORT_ENABLED=false`), the preserved `100` rows are kept strictly read-only as an offline fallback when `data.gov.in` is unreachable; live API responses are never automatically inserted or cached.
- **`llps`**: Primary local registry table storing unique `llpin` (`VARCHAR(30)` without restrictive length assumptions), `25,259` imported Tamil Nadu LLP records, nullable `llp_name`, `llp_status`, `incorporation_date`, `registered_state`, `district`, `roc_code`, `registered_office_address`, `obligation_of_contribution`, `number_of_partners`, `number_of_designated_partners`, `industrial_activity`, `raw_source_data`, `source_id`, `last_verified_at`.

---

## 3. Running Migrations

```powershell
cd backend
.\venv\Scripts\activate
$env:FLASK_APP = "run.py"
flask db upgrade
flask db current

# Inspect read-only database record counts & LLP geographic scope
flask dataset-status

# Reproduce local LLP dataset population safely on an empty PostgreSQL DB (idempotent / non-destructive)
flask import-llps --file "C:\path\to\llp_master_data.csv"
```

> **Note:** Raw datasets (`.csv`, `.xlsx`) and PostgreSQL backups (`.dump`) are intentionally omitted from GitHub; see [`DATASET_AND_GITHUB_AUDIT.md`](DATASET_AND_GITHUB_AUDIT.md) for exact local/Render inventory and reproducible setup details.
