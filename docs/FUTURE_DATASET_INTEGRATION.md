# Dataset Integration Architecture (Company & LLP Pipelines)

---

## 1. Company Master Data (`data.gov.in` API + CSV/XLSX)

- **Official Source:** `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` (*Registrars of Companies (RoC)-wise Company Master Data*).
- **Important Gateway Behavior:** Requests to `api.data.gov.in` must send an explicit application header (`User-Agent: CIN-LLPIN-Checker/1.0`); Python `requests`' default `python-requests/*` User-Agent is silently dropped by the gateway.
- **Coverage Note:** The source portal notes baseline data coverage up to 3 November 2023 alongside periodic dataset refreshes (`updated_date` is captured in `dataset_imports.error_summary` metadata).
- **Controlled Pagination:** `POST /api/v1/import/company-master` caps individual requests at `100` records (`limit` and `page_size`), commits page by page so interrupted syncs can resume via `offset`, deduplicates CINs, isolates malformed rows with SQLAlchemy savepoints, and upserts existing records by unique `cin`.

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

- All lookup keys (`companies.cin`, `llps.llpin`) and high-selectivity filters (`company_name`, `company_status`, `company_class`, `company_category`, `state_code`, `registered_state`, `nic_code`) are indexed in PostgreSQL.
- Paginated listing endpoints (`GET /api/v1/companies`, `GET /api/v1/llps`) never load the entire table into browser or server memory.
- For multi-million-row bulk ingestion outside HTTP request timeouts, run chunked CLI/worker jobs reusing `import_companies_from_api(limit=..., page_size=100, offset=...)` or PostgreSQL `COPY` / `INSERT ... ON CONFLICT (cin) DO UPDATE` in batches of 1,000–5,000 records.
