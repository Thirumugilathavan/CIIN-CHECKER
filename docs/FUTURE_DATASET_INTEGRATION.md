# Dataset Integration Architecture (Company & LLP Pipelines)

---

## 1. Company Master Data (`data.gov.in` API + CSV/XLSX)

- **Official Source:** `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` (*Registrars of Companies (RoC)-wise Company Master Data*).
- **Important Gateway & Rate-Limit Behavior:** Requests to `api.data.gov.in` must send `User-Agent: CIN-LLPIN-Checker/1.0` (`python-requests/*` is silently dropped). Live benchmarks showed `limit=100` takes `~15.5s` and `limit=500` takes `~45.4s` (~11 records/sec sustained API throughput; `X-Ratelimit-Limit: -1`). Therefore `DATA_GOV_BATCH_SIZE` defaults to `100` (max `500`) with `60s` timeout and exponential backoff on `429`/`5xx`/timeouts.
- **Coverage Note:** The source portal notes historical baseline data coverage up to **3 November 2023** alongside API metadata snapshots (`updated_date` captured per batch). Imported counts must never be represented as a live MCA register.
- **Durable Resumable Background Worker:** `POST /api/v1/import/company-master/start` spawns a daemon worker guarded against concurrent duplicate jobs (`409 Conflict`). Each page commits transactionally to `companies` and `dataset_import_batches`, advancing `current_offset` checkpoint. Pause (`PAUSED`), server restarts (`INTERRUPTED` detected via `PROCESS_BOOT_AT` / stale heartbeats), or network dropouts can resume cleanly via `/resume` from the exact saved offset, and failed batch slices can be replayed via `/retry-failed`.
- **Expected Full-Dataset Runtime:** Pulling all `~3,738,721` records sequentially via the paginated JSON API takes `~94 hours` and `~2.5–3.5 GB` of PostgreSQL disk; use CSV/XLSX bulk upload when official full-dump files are available, or run resumable API sync batches incrementally from `/datasets`.

---

## 2. LLP Master Data (`mcacdm.nic.in` Manual Export + CSV/XLSX Upload)

- **Investigation Finding:** Official MCA Corporate Data Management LLP Master Details (`https://mcacdm.nic.in/company-master-details` → *LLP Master Details* tab) are served behind an interactive CAPTCHA export form (`captcha.php?context=llp`) with no unauthenticated public REST API.
- **Supported Workflow:** Download the official LLP `.csv` or `.xlsx` file manually from MCA CDM (or `data.gov.in`), preview headers/rows via `POST /api/v1/import/preview` (with automatic & manual column mapping), and upload via **Datasets** (`POST /api/v1/import/llps/upload`, configurable up to 25 MB / 100,000 rows by default).
- **Supported Column Headers (Case-Insensitive, Extra-Space Normalized):**
  - Required: `LLPIN` (`LLPin`, `LLP Identification Number`, `LLP No`)
  - Mapped MCA & Extended Fields: `LLP Name` (`LLP  Name`, nullable for sparse records where MCA reports `"null"`), `Company Registration Date` (`Incorporation Date`, `Date of Incorporation`), `Company ROC` (`ROC`, `ROC Code`), `Company State` (`State`, `Registered State`), `Company District` (`District`), `Company Status` (`LLP Status`, `Status`), `Company Industrial Classification` (`Industrial Activity`), `Company Address` (`Registered Office Address`, `Address`), `Obligation of Contribution`, `Number of Partners`, `Number of Designated Partners`.
- **Non-Destructive Upsert & Error Reporting:** Normalizes LLPINs via `validate_llpin()`, skips unchanged duplicate rows on re-import, preserves existing valid database fields when incoming cells are blank/null, commits in 500-row batches with savepoint isolation, and exports failed rows via `GET /api/v1/imports/<id>/errors/export`.

---

## 3. Scaling Toward 3.7M+ Records

- All lookup keys (`companies.cin`, `llps.llpin`) and high-selectivity filters (`company_name`, `company_status`, `company_class`, `company_category`, `state_code`, `registered_state`, `nic_code`, `roc_code`, `incorporation_date`) are indexed in PostgreSQL.
- Paginated listing endpoints (`GET /api/v1/companies`, `GET /api/v1/llps`) never load the entire table into browser or server memory.
- For multi-million-row ingestion, start a durable job via `/datasets` (`Start Import`, leave *Record Limit* blank or specify a target slice) or `POST /api/v1/import/company-master/start`. Each page commits independently; `Pause` or `Resume` continues from `current_offset`. If the backend restarts during a sync, orphaned `RUNNING` jobs are automatically marked `INTERRUPTED` on startup and can resume from the last committed offset.

---

## 4. Troubleshooting API Sync Issues

- **API Timeout / HTTP 502–504:** Keep `DATA_GOV_BATCH_SIZE <= 100`–`200` and `DATA_GOV_REQUEST_TIMEOUT >= 60`; transient failures trigger exponential backoff retries and save `current_offset` cleanly for `Resume`.
- **HTTP 409 `IMPORT_ALREADY_RUNNING`:** Only one background sync runs at a time; monitor `/api/v1/import/company-master/status` or pause/cancel the active job before starting another.
- **HTTP 401/403 on Import Endpoints:** Provide `ADMIN_IMPORT_TOKEN` in the Datasets UI `X-Admin-Token` field (production blocks unauthenticated import requests).
