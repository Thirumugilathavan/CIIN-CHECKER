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
- **`companies`**: Stores 21-char unique `cin` plus all 16 mapped fields from `data.gov.in` RoC Master Data (`company_name`, `company_status`, `listing_status`, `company_class`, `company_category`, `company_subcategory`, `incorporation_date`, `registration_year`, `state_code`, `registered_state`, `roc_code`, `authorized_capital`, `paid_up_capital`, `registered_office_address`, `indian_foreign_company`, `nic_code`, `industrial_classification`, `raw_source_data`, `source_id`, `last_verified_at`).
- **`llps`**: Stores unique `llpin` (`VARCHAR(30)` without restrictive length assumptions), nullable `llp_name`, `llp_status`, `incorporation_date`, `registered_state`, `district`, `roc_code`, `registered_office_address`, `obligation_of_contribution`, `number_of_partners`, `number_of_designated_partners`, `industrial_activity`, `raw_source_data`, `source_id`, `last_verified_at`.

---

## 3. Running Migrations

```powershell
cd backend
.\venv\Scripts\activate
$env:FLASK_APP = "run.py"
flask db upgrade
flask db current
```
