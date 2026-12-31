# Database & GitHub Dataset Audit

**Repository:** `https://github.com/Thirumugilathavan/CIIN-CHECKER`  
**Branch:** `feature/data-integration-dashboard`

This audit explains why corporate datasets do not appear as files in the GitHub file tree, documents exact local vs. hosted PostgreSQL state, and provides a safe, reproducible setup workflow for fresh environments.

---

## 1. Why Datasets Are Not Visible on GitHub

No raw corporate datasets (`.csv`, `.xlsx`), database binaries (`.sqlite`, `.db`), or PostgreSQL backups (`.dump`, `.bak`, `.sql.gz`) are committed to GitHub:

1. **Intentional Repository Hygiene & `.gitignore` Policy:**
   - [`.gitignore`](../.gitignore) explicitly excludes `.env*`, `*.db`, `*.sqlite`, `*.sqlite3`, `*.dump`, `*.bak`, and `*.sql.gz`.
   - When the original ChatGPT archive was added under `ai-chats/`, its `5,429,444`-byte raw CSV attachment (`llp_master_data_2026-12-31.csv`) was intentionally omitted from Git tracking so multi-megabyte government CSV exports do not bloat repository clones or redistribute bulk dumps publicly.
2. **Company Data Architecture (Live API Instead of Static Dump):**
   - Full Indian company master data comprises `3.73M+` records on `data.gov.in`. Downloading and committing millions of records to GitHub or PostgreSQL is avoided by architecture (`COMPANY_BULK_IMPORT_ENABLED=false`): CIN queries validate syntax locally and fetch live records from `api.data.gov.in`.
3. **Database Files Checked Into Git Are Schema & Unseeded Templates Only:**
   - [`database/schema.sql`](../database/schema.sql) (`6,165` bytes): Complete PostgreSQL DDL mirror.
   - [`database/sample_data.sql`](../database/sample_data.sql) (`2,965` bytes): Safe, unseeded SQL template where sample `INSERT` examples remain commented out so no unverified entities are ever fabricated.

---

## 2. Dataset & Artifact Inventory (Repo vs. Local Machine)

| Artifact / Asset | Exact Location | Size | Tracked in GitHub? | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| PostgreSQL DDL schema | `database/schema.sql` | `6,165` B | **Yes** | Reference SQL schema matching Alembic head `02c2d031952e` |
| Unseeded SQL template | `database/sample_data.sql` | `2,965` B | **Yes** | Safe commented template (zero fabricated entities) |
| MCA validation rules JSON | `validation_rules.json` (+ synchronized copies in `backend/` & `frontend/`) | ~15 KB | **Yes** | Shared CIN/LLPIN syntax, 40 state codes & 12 company types |
| Original MCA LLP CSV | `C:\Users\HP\Downloads\llp_master_data_2026-12-31.csv` | `5,429,444` B | **No** (external local) | Official Tamil Nadu MCA LLP master file (`25,259` records) |
| PostgreSQL backup dump | `D:\CIN_CHECKER_BACKUPS\cin_checker_20261231_175605.dump` | `2,235,818` B | **No** (`.dump` ignored) | Local PG custom-format backup restored to Render PG |

---

## 3. Database Connection Topology & Models

- **Models (`backend/app/models/`):**
  - `companies` (`Company`): 21-char unique `cin`, 16 `data.gov.in` metadata fields, indexes on `cin`, `company_name`, `company_status`, `company_class`, `company_category`, `state_code`, `registered_state`, `nic_code`, `roc_code`, `incorporation_date`.
  - `llps` (`LLP`): unique `llpin` (`VARCHAR(30)`), nullable `llp_name`, `llp_status`, `incorporation_date`, `registered_state`, `district`, `roc_code`, `registered_office_address`, `obligation_of_contribution`, partner counts, `industrial_activity`.
  - `data_sources` (`DataSource`), `dataset_imports` (`DatasetImport`), `dataset_import_batches` (`DatasetImportBatch`): Source provenance, batch execution metrics, rejected rows JSON, and resumable checkpoints.
- **Alembic Revisions (`backend/migrations/versions/`):**
  1. `0001_initial_schema`
  2. `a3eb37044752_add_master_data_and_import_tracking_`
  3. `5abcde9f7356_add_llp_district_and_rejected_report`
  4. `02c2d031952e_add_durable_company_import_job_and_` *(Current Head)*
- **Environment Split (Zero Secrets Printed):**
  - **Local development (`backend/.env`):** `postgresql+psycopg` connecting to `localhost:5432`, database `cin_checker`.
  - **Production / Render (`DATABASE_URL` in Render / Vercel env vars):** External Render PostgreSQL (`singapore-postgres.render.com`, database `cin_checker`) with automatic `postgresql+psycopg://` scheme normalization, `sslmode=require`, and `NullPool` when `VERCEL=1`.

---

## 4. Verified Read-Only Database State & Geographic Coverage

Verified identically across **Local PostgreSQL (`19.0`)** and **Render PostgreSQL (`18.7`)** at Alembic head `02c2d031952e`:

| Metric / Entity | Verified Count | Scope / Policy Role |
| :--- | :---: | :--- |
| `companies` | **100** | Controlled snapshot kept read-only solely for offline fallback when `data.gov.in` is unreachable |
| `llps` | **25,259** | Primary local MCA LLP dataset (**100% Tamil Nadu**: `ROC Chennai` = `19,561`, `ROC Coimbatore` = `5,698`) |
| `data_sources` | **2** | `data.gov.in — RoC-wise Company Master Data` (`API`), `MCA CDM / Manual LLP Master Dataset` (`CSV`) |
| `dataset_imports` | **6** | Historical API & LLP CSV import audit logs |
| `dataset_import_batches` | **5** | Per-offset historical batch telemetry |
| `llps` with missing/null `llp_name` | **1** | Valid `AAY-4691` surfaced accurately as `Record found` + `Name unavailable` + `Active` |

- **Top Verified LLP Districts (Tamil Nadu):** Chennai (`10,891`), Coimbatore (`3,658`), Kanchipuram (`2,505`), Tiruvallur (`1,462`), Salem (`593`), Madurai (`550`), Erode (`528`), Tiruchirappalli (`494`), Kancheepuram (`474`), Vellore (`387`).
- **Representative Non-Sensitive Sample Records:**
  - `companies`: `U27900GJ2025PTC166696` (`EMSGLOB TECHNOLOGIES PRIVATE LIMITED`, `Active`, `Unlisted`, `Gujarat`, `ROC Ahmedabad`); `U27900GJ2025PTC167077` (`EZY AUTOMATION PRIVATE LIMITED`); `U27900GJ2025PTC171423` (`SHAKTI5 PRIVATE LIMITED`).
  - `llps`: `AAA-0016` (`AAB FOODS LLP`, `Active`, `Tamil Nadu`, `Chennai`, `ROC Chennai`); `AAA-0037` (`ART & LOGISTICS (CHENNAI) LLP`, `Strike Off`, `Tamil Nadu`, `Chennai`, `ROC Chennai`); `AAY-4691` (`llp_name=NULL`, `Active`, `Tamil Nadu`, `Coimbatore`, `ROC Coimbatore`).

---

## 5. Data Source Split (PostgreSQL vs. Live API)

| Lookup Type | Primary Runtime Source | Role of PostgreSQL | Notes on Fresh / Empty Deploy |
| :--- | :--- | :--- | :--- |
| **CIN** (`/api/v1/companies/<cin>`) | **Live `data.gov.in` API** (`filters[CIN]`) | Optional read-only fallback (`100` rows) strictly during API outage | **Works immediately** on an empty DB without any CSV or seed rows (provided `DATA_GOV_API_KEY` is configured). |
| **LLPIN** (`/api/v1/llps/<llpin>`) | **PostgreSQL `llps` table** | Authoritative runtime lookup store (`25,259` TN records) | Schema initializes cleanly on empty PostgreSQL (`flask db upgrade`), returning `404 NO_MATCH` until LLP data is loaded or connected to `cin-checker-db`. |
| **Batch** (`/api/v1/validate`) | Live `data.gov.in` (CIN) + SQL (LLPIN) | Serves LLPIN batch & outage fallback | Runs syntax validation cleanly regardless of DB row count. |

---

## 6. Fresh Deployment Portability & Safe Reproducible Setup

### Verification on Fresh Empty Schema
- Offline Alembic SQL compilation (`flask db upgrade --sql`) cleanly generates full PostgreSQL DDL (`225` SQL lines creating `alembic_version`, `data_sources`, `dataset_imports`, `companies`, `llps`, `dataset_import_batches`) with **zero dependency on any CSV file**.
- Application routes (`/api/v1/stats`, `/api/v1/llps/<llpin>`, `/api/v1/validate`) operate cleanly with empty tables (`total_companies=0`, `total_llps=0`, `LLPIN -> 404 NO_MATCH`) without raising startup errors. *(Note: `/api/v1/health` executes PostgreSQL's `SELECT current_database()`, so PostgreSQL 14+ is required as documented.)*

### Recommended Safe Setup Options

1. **Production / Vercel Cloud Setup (Existing Populated Render DB — No CSV in Git Needed):**
   - Set Vercel's `DATABASE_URL` directly to the already-migrated Render PostgreSQL `cin-checker-db` External URL (TLS `sslmode=require` + `NullPool` apply automatically when `VERCEL=1`). Do **not** reset tables or re-import CSV dumps during builds.
2. **Fresh Local / Developer PostgreSQL Setup (Without Committing Raw CSVs to Git):**
   - Step 1: Create empty PostgreSQL database `cin_checker` and configure `backend/.env` from `backend/.env.example`.
   - Step 2: Initialize schema cleanly:
     ```powershell
     cd backend
     .\venv\Scripts\activate
     $env:FLASK_APP = "run.py"
     flask db upgrade
     ```
   - Step 3: Optionally verify counts read-only or import an independently obtained official MCA `.csv`/`.xlsx` dataset using the non-destructive Flask CLI helper ([`backend/app/cli.py`](../backend/app/cli.py)):
     ```powershell
     flask dataset-status
     flask import-llps --file "C:\path\to\llp_master_data.csv"
     ```
   - Step 4: Alternatively restore an operator-managed `.dump` archive via `pg_restore` into a clean PostgreSQL database (`D:\CIN_CHECKER_BACKUPS\` holds your private local backup, kept outside Git).
