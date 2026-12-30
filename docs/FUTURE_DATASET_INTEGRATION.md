# Future Dataset Integration Architecture

This application ships **without** an external MCA API integration and **without** bundled fabricated company/LLP data. The PostgreSQL database and SQLAlchemy layer are designed so user-supplied official CSV or Excel datasets (e.g., from `data.gov.in` or authorized MCA master-data exports) can be ingested cleanly in future iterations without breaking existing REST API contracts.

---

## 1. Planned Import Pipeline

```text
Dataset File (CSV / XLSX)
  └─▶ 1. File Validation (extension, encoding, size, required headers)
       └─▶ 2. Column Mapping (map source headers → canonical company/LLP fields)
            └─▶ 3. Data Normalization (trim whitespace, uppercase CIN/LLPIN, hyphenate LLPIN)
                 └─▶ 4. Identifier Validation (reuse cin_validator.py / llpin_validator.py)
                      └─▶ 5. Duplicate Detection (in-batch deduplication & conflict strategy)
                           └─▶ 6. Batch Upsert (PostgreSQL INSERT ... ON CONFLICT DO UPDATE)
                                └─▶ 7. Import Report (persist summary into dataset_imports)
```

---

## 2. Database Support Already Built

- **`data_sources`**: Stores provenance metadata (`source_name`, `source_type`, `source_url`, `last_synced_at`) so every returned record in `/api/v1/validate`, `/api/v1/companies/<cin>`, and `/api/v1/llps/<llpin>` reports where its data came from.
- **`dataset_imports`**: Logs `dataset_name`, `filename`, `total_records`, `inserted_records`, `updated_records`, `failed_records`, `imported_at`, and `status`.
- **`companies` and `llps`**: Enforce unique constraints on `cin` and `llpin`, carry `source_id` foreign keys and `last_verified_at` timestamps, and index searchable columns (`company_name`, `llp_name`, `company_status`, `llp_status`, `registered_state`).

---

## 3. Recommended Batch Ingestion Strategy

1. **Idempotent Upserts:** Use PostgreSQL `INSERT ... ON CONFLICT (cin) DO UPDATE` (and `(llpin)`) inside chunked transactions (e.g., 1,000–5,000 rows per batch) so re-importing updated monthly snapshots refreshes existing records safely.
2. **Header Normalization:** Normalize source column names (lowercasing, stripping punctuation/spaces) before applying a configurable column-mapping dictionary (e.g., mapping `"Corporate Identification Number"` / `"CIN"` → `cin`).
3. **Quarantine Invalid Rows:** Invalid or malformed source rows should be counted in `dataset_imports.failed_records` and emitted to an error report CSV rather than halting the entire file import.
4. **API Stability:** Because `/api/v1/validate` already executes batched `IN` queries and returns `record` + `source` + `last_verified_at`, populated datasets become immediately queryable with zero frontend or API contract changes.
