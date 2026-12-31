# Dataset Integration Architecture (Company & LLP Pipelines)

---

## 1. Company Master Data (`data.gov.in` Live API Architecture)

- **Active Policy (`CIN` = Live `data.gov.in` API, No Bulk Storage):** Bulk downloading of millions of CIN records is disabled (`COMPANY_BULK_IMPORT_ENABLED=false`). Individual CIN lookups validate locally and query `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` live via exact uppercase `filters[CIN]=<CIN>` (`1.1–2.8s` verified response time) without writing API responses to PostgreSQL.
- **Important Gateway & Filter Behavior:** Requests send `User-Agent: CIN-LLPIN-Checker/1.0`, throttle requests (`DATA_GOV_MIN_INTERVAL_SECONDS=0.15`), and apply exponential backoff on timeouts/HTTP `429`/`5xx`. Because `filters[CIN]` on `api.data.gov.in` is case-sensitive, inputs are normalized to uppercase locally first.
- **Coverage Note & Offline Fallback:** The source portal notes historical baseline coverage through **3 November 2023** alongside API metadata snapshots (`updated_date`); live responses are not a guaranteed real-time MCA register. Existing PostgreSQL `companies` rows (`100` preserved records) are used strictly as read-only fallback when the API is unreachable, clearly badged as potentially outdated fallback data.
- **Historical Sync Archive:** Prior controlled import jobs (`#1`, `#48`, `#49`, `#50`) and `dataset_import_batches` remain in PostgreSQL read-only for reference, while bulk start/resume endpoints return `403 BULK_CIN_IMPORT_DISABLED`.

---

## 2. LLP Master Data (`mcacdm.nic.in` Manual Export + CSV/XLSX Upload)

- **Investigation Finding:** Official MCA Corporate Data Management LLP Master Details (`https://mcacdm.nic.in/company-master-details` → *LLP Master Details* tab) are served behind an interactive CAPTCHA export form (`captcha.php?context=llp`) with no unauthenticated public REST API.
- **Supported Workflow:** Download the official LLP `.csv` or `.xlsx` file manually from MCA CDM (or `data.gov.in`), inspect headers/rows via `POST /api/v1/import/preview` (with automatic & manual column mapping), and upload via the protected backend admin API (`POST /api/v1/import/llps/upload`, configurable up to 25 MB / 100,000 rows by default). Note: administrative upload and sync UIs are intentionally decoupled from the public verification web frontend.
- **Supported Column Headers (Case-Insensitive, Extra-Space Normalized):**
  - Required: `LLPIN` (`LLPin`, `LLP Identification Number`, `LLP No`)
  - Mapped MCA & Extended Fields: `LLP Name` (`LLP  Name`, nullable for sparse records where MCA reports `"null"`), `Company Registration Date` (`Incorporation Date`, `Date of Incorporation`), `Company ROC` (`ROC`, `ROC Code`), `Company State` (`State`, `Registered State`), `Company District` (`District`), `Company Status` (`LLP Status`, `Status`), `Company Industrial Classification` (`Industrial Activity`), `Company Address` (`Registered Office Address`, `Address`), `Obligation of Contribution`, `Number of Partners`, `Number of Designated Partners`.
- **Non-Destructive Upsert & Error Reporting:** Normalizes LLPINs via `validate_llpin()`, skips unchanged duplicate rows on re-import, preserves existing valid database fields when incoming cells are blank/null, commits in 500-row batches with savepoint isolation, and exports failed rows via `GET /api/v1/imports/<id>/errors/export`.

---

## 3. Scaling Toward 3.7M+ Records

- All lookup keys (`companies.cin`, `llps.llpin`) and high-selectivity filters (`company_name`, `company_status`, `company_class`, `company_category`, `state_code`, `registered_state`, `nic_code`, `roc_code`, `incorporation_date`) are indexed in PostgreSQL.
- Paginated listing endpoints (`GET /api/v1/companies`, `GET /api/v1/llps`) never load the entire table into browser or server memory.
- For controlled administrative syncs (when `COMPANY_BULK_IMPORT_ENABLED=true`), start a durable job via `POST /api/v1/import/company-master/start`. Each page commits independently; `Pause` or `Resume` continues from `current_offset`. If the backend restarts during a sync, orphaned `RUNNING` jobs are automatically marked `INTERRUPTED` on startup and can resume from the last committed offset.

---

## 4. Troubleshooting API Sync Issues

- **API Timeout / HTTP 502–504:** Keep `DATA_GOV_BATCH_SIZE <= 100`–`200` and `DATA_GOV_REQUEST_TIMEOUT >= 60`; transient failures trigger exponential backoff retries and save `current_offset` cleanly for `Resume`.
- **HTTP 409 `IMPORT_ALREADY_RUNNING`:** Only one background sync runs at a time; monitor `/api/v1/import/company-master/status` or pause/cancel the active job before starting another.
- **HTTP 401/403 on Import Endpoints:** Provide `ADMIN_IMPORT_TOKEN` in the `X-Admin-Token` (or `Authorization: Bearer`) request header when invoking protected `/api/v1/import/*` backend API routes (production blocks unauthenticated import requests, and the internal Datasets UI was removed from the public frontend).
