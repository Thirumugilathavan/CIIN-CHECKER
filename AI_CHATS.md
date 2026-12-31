# AI_CHATS.md — Engineering History, Architecture & Technical Decision Log

**Project:** `CIIN-CHECKER` (**CIN & LLPIN Checker**)  
**Repository:** https://github.com/Thirumugilathavan/CIIN-CHECKER  
**Active Branch:** `feature/data-integration-dashboard` (branched from `main` @ `b720cc0`)  
**Companion Raw Chat Archive:** [`ai-chats/Explain CIN Checker_.md`](ai-chats/Explain%20CIN%20Checker_.md) ([`ai-chats/README.md`](ai-chats/README.md))  

> This document provides a **factual, Git-verified engineering record** of the `CIIN-CHECKER` platform—covering architecture decisions, database design, external API integration, validation rules, deployment engineering, test verification, and the chronological AI-assisted development log. For the raw, unedited prompt-and-response conversation export submitted for evaluation, refer directly to [`ai-chats/Explain CIN Checker_.md`](ai-chats/Explain%20CIN%20Checker_.md).

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technical Architecture](#2-technical-architecture)
3. [Database Implementation & Verified State](#3-database-implementation--verified-state)
4. [External API Integration & Validation Engine](#4-external-api-integration--validation-engine)
5. [Deployment Architecture & Verification Boundary](#5-deployment-architecture--verification-boundary)
6. [Environment Variables Reference](#6-environment-variables-reference)
7. [Development & Testing History](#7-development--testing-history)
8. [AI-Assisted Development Log (Chronological Engineering Record)](#8-ai-assisted-development-log-chronological-engineering-record)
9. [Current Project Status & Future Roadmap](#9-current-project-status--future-roadmap)

---

## 1. Project Overview

- **Project Name:** `CIIN-CHECKER` (**CIN & LLPIN Checker**)
- **Purpose & Problem Solved:** Indian corporate compliance workflows require checking **21-character Corporate Identification Numbers (CIN)** and **Limited Liability Partnership Identification Numbers (LLPIN)** extracted from invoices, contracts, regulatory filings, and KYC spreadsheets. Existing ad-hoc tools commonly force users to switch between single-CIN, single-LLPIN, and bulk tabs, incorrectly reject unfamiliar 3-letter CIN category codes, conflate format validity with active legal registration, or expose internal admin/import controls to end users.
- **Target Users & Intended Use Cases:**
  - Chartered Accountants (CAs), Company Secretaries (CS), lawyers, compliance analysts, and business owners performing vendor due diligence, onboarding KYC checks, and batch regulatory audits.
- **Core Capabilities Implemented:**
  - **Single Universal Verification Surface (`VerifyPage`):** Automatically recognizes single CINs, single LLPINs, or mixed multi-identifier batches separated by newlines, commas, semicolons, tabs, or clean spaces without mode switching.
  - **Position-Aware Local Syntax Validation:** Checks CIN length (21 chars) and independent segment rules (listing indicator, 5-digit NIC code, 40 MCA state/ROC jurisdiction codes incl. legacy codes, incorporation year, 3-letter company category with non-blocking warnings for unmapped categories, and 6-digit registration number) as well as MCA LLPIN syntax (`AAA-1234` / `AAA1234`).
  - **Hybrid Registry Architecture:** Queries the official `data.gov.in` RoC Company Master Data API **live** for CIN lookups (with read-only fallback to preserved PostgreSQL snapshot rows only on upstream outages) and queries local **PostgreSQL** (`cin_checker.llps`) for LLPIN lookups.
  - **Transparent Status Semantics:** Separates **`verification_status`** (`RECORD_FOUND`, `NAME_UNAVAILABLE`, `NO_MATCH`, `INVALID_INPUT`, `LOOKUP_FAILED`) from entity **`registration_status`** (`Active`, `Strike Off`, etc.), handling nullable source names cleanly (e.g., LLP `AAY-4691`).
  - **Deduplicated Chunked Bulk Execution & Safe Exports:** Deduplicates identical valid normalized identifiers prior to dispatching chunked API requests, preserves every user-submitted row and order, provides `AbortController` cancellation, filters results by status, and exports formula-neutralized RFC 4180 CSVs.
- **Current Implementation Status:**
  - Application features, backend REST API, PostgreSQL schema + migrations, Render PostgreSQL migration parity, backend/frontend automated test suites, ESLint, Vite build, Vercel Services configuration (`vercel.json`), and raw chat archive (`ai-chats/`) are completed and verified on branch `feature/data-integration-dashboard`.
  - Live public cloud hosting URL (Vercel) and demonstration video remain **pending user execution** outside local development.

---

## 2. Technical Architecture

```text
React 19 + Vite 6 SPA (/ & /guide)
   │  (Axios via same-origin /api/v1 on deployed domains;
   │   http://localhost:5000/api/v1 locally)
   ▼
Flask 3 REST API (run.py → create_app(), CORS on /api/*)
   ├── CIN Validation & Live Lookup ──▶ api.data.gov.in (filters[CIN], no DB auto-write)
   │                                       └──▶ PostgreSQL `companies` (100 snapshot rows, outage fallback only)
   ├── LLPIN Validation & DB Lookup ──────▶ PostgreSQL `llps` (25,259 Tamil Nadu MCA records)
   └── Protected Admin Operations ────────▶ require_admin_access (backend-only; hidden from public SPA)
```

### Frontend Architecture (`frontend/`)

- **Core Stack:** React `19.0.0`, Vite `6.3.5`, React Router DOM `7.5.0`, Axios `1.8.4`, Lucide React `1.0.0`, plain modular CSS (`global.css`, `dashboard.css`, `components.css`, `responsive.css`).
- **Routing (`frontend/src/App.jsx`):**
  - `/` → `VerifyPage` (sole primary verification workspace)
  - `/bulk` → redirects to `/`
  - `/guide` & `/about` → `GuidePage` (CIN/LLPIN format reference guide)
  - `*` → `NotFound`
  - Administrative pages (`Datasets`, `Directory`, `Statistics`, `Sidebar`, `CompanyApiImportPanel`) were intentionally removed from public routes in commit `908f2de` so public users see a focused verification interface.
- **State, Validation & API Layer:**
  - [`frontend/src/hooks/useVerification.js`](frontend/src/hooks/useVerification.js): Manages live token detection (`summarizeDetectedInput`), empty/over-limit (`MAX_BULK_IDENTIFIERS = 250`) guards, sequential chunking (`LLPIN_CHUNK_SIZE = 50`, `CIN_CHUNK_SIZE = 5`), `AbortController` cancellation, duplicate row annotations (`annotateDuplicates`), and progress metrics.
  - [`frontend/src/utils/validators.js`](frontend/src/utils/validators.js): Mirrors client-side CIN and LLPIN format validation prior to HTTP calls (prevents unnecessary network requests on malformed inputs).
  - [`frontend/src/utils/verificationStatus.js`](frontend/src/utils/verificationStatus.js): Maps API payloads cleanly into user-facing badges and entity name fallbacks (e.g., `"LLP name not available in source dataset"` when `entity_name_missing` is `true`).
  - [`frontend/src/utils/exportCSV.js`](frontend/src/utils/exportCSV.js): Generates RFC 4180 CSV downloads with formula-injection protection.
  - [`frontend/src/services/api.js`](frontend/src/services/api.js): `resolveDefaultApiBaseUrl()` resolves `VITE_API_URL` if configured, `/api/v1` same-origin on non-localhost deployed origins, or `http://localhost:5000/api/v1` locally; `normalizeApiError()` translates HTTP/timeout/rate-limit errors into restrained public messages.
- **Presentation Components:** `Navbar.jsx`, `EntityDetailsPanel.jsx`, `BulkResultsPanel.jsx`, `ErrorMessage.jsx`, `LoadingSpinner.jsx`.

### Backend Architecture (`backend/`)

- **Core Stack:** Python 3 (pinned `3.12` via [`backend/.python-version`](backend/.python-version)), Flask `>=3.1.0`, Flask-SQLAlchemy `>=3.1.1`, Flask-Migrate `>=4.1.0` (Alembic), Flask-CORS `>=5.0.0`, SQLAlchemy `>=2.0.36`, Psycopg 3 (`psycopg[binary]>=3.2.3`), `python-dotenv`, `requests`, `openpyxl`, `gunicorn`, `pytest`.
- **Entrypoint & Factory:** [`backend/run.py`](backend/run.py) resolves explicit `FLASK_ENV` before `create_app()` loads `.env` (defaulting `VERCEL=1` strictly to `production`), and [`backend/app/__init__.py`](backend/app/__init__.py) initializes SQLAlchemy, Alembic Migrate, CORS (`r"/api/*"`), blueprint registration, and uniform JSON error handlers (`RequestEntityTooLarge` → `413`, `HTTPException`, fallback `500`).
- **REST API Blueprints (`backend/app/routes/`):**

| Method(s) | Route | Source Module | Access & Responsibility |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | `routes/health.py` | DB connectivity ping (`SELECT current_database()`), `data_gov_configured` boolean, non-secret auth mode |
| `POST` | `/api/v1/validate` | `routes/validation.py` | Validates & verifies mixed CIN/LLPIN/unknown payloads (max `500` items; concurrent live CIN + bulk SQL LLP lookup) |
| `GET` | `/api/v1/companies/<cin>` | `routes/companies.py` | Live `data.gov.in` CIN lookup (local DB fallback strictly on API outage) |
| `GET` | `/api/v1/companies`, `/companies/export` | `routes/companies.py` | Read-only listing and CSV export of preserved snapshot rows |
| `GET` | `/api/v1/llps/<llpin>`, `/llps`, `/llps/export` | `routes/llps.py` | LLPIN normalization, PostgreSQL `llps` lookup, filtered listing (`q`, `status`, `state`, `district`), CSV export |
| `GET` | `/api/v1/stats` | `routes/stats.py` | PostgreSQL-backed record counts, distributions, sources, and import history metadata |
| `GET`/`POST` | `/api/v1/sources`, `/imports*`, `/import/*` | `routes/imports.py` | Backend dataset provenance, import/batch audit logs, file preview, LLP CSV/XLSX upload (`require_admin_access`), and kill-switched company sync routes (`COMPANY_BULK_IMPORT_ENABLED=false`) |

---

## 3. Database Implementation & Verified State

- **Engine & Driver:** PostgreSQL (`cin_checker`), connected via SQLAlchemy 2 + **Psycopg 3** (`postgresql+psycopg://`). Notice [`backend/config.py`](backend/config.py) normalizes legacy `postgres://` and `postgresql://` URLs automatically into `postgresql+psycopg://` and appends `sslmode=require` on external remote FQDNs.
- **Database Schema (`backend/app/models/` & [`database/schema.sql`](database/schema.sql)):**

| Table | Purpose & Key Columns | Indexes & Constraints |
| :--- | :--- | :--- |
| `data_sources` | Tracks external API and manual dataset origins (`source_name`, `source_type`, `source_url`, `last_synced_at`) | Primary key `id` (`BIGSERIAL`); referenced via `SET NULL` FKs |
| `companies` | Preserved company snapshot (`cin` `VARCHAR(21)` unique, `company_name`, `company_status`, `listing_status`, `company_class`, `company_category`, `company_subcategory`, `incorporation_date`, capitals `NUMERIC(20,2)`, `state_code`, `roc_code`, `nic_code`, `industrial_classification`, `raw_source_data` `JSON`, `source_id`) | Unique `cin`, indexes on `cin`, `company_name`, `company_status`, `company_class`, `company_category`, `state_code`, `registered_state`, `nic_code`, `roc_code`, `incorporation_date`, `source_id` |
| `llps` | Primary local LLP registry (`llpin` `VARCHAR(30)` unique, nullable `llp_name`, `llp_status`, `incorporation_date`, `registered_state`, `district`, `roc_code`, `registered_office_address`, `obligation_of_contribution`, partner counts, `industrial_activity`, `raw_source_data` `JSON`, `source_id`) | Unique `llpin`, indexes on `llpin`, `llp_name`, `llp_status`, `registered_state`, `district`, `roc_code`, `source_id` |
| `dataset_imports` | Audit & checkpoint ledger (`dataset_name`, `import_type`, `job_mode`, `start_offset`, `current_offset`, `target_limit`, `batch_size`, counts, `status`, `error_summary` `JSON`, `rejected_rows` `JSON`, `failed_offsets` `JSON`, `pause_requested`, `cancel_requested`) | Indexes on `source_id`, `status`, `imported_at` |
| `dataset_import_batches` | Per-offset telemetry (`import_id` FK, `batch_number`, `offset`, `batch_limit`, inserted/updated/skipped/failed counts, `duration_ms`, `status`, `error_message`) | `ON DELETE CASCADE` FK to `dataset_imports.id`, index on `import_id` |

- **Alembic Migration History (`backend/migrations/versions/`):**
  1. `0001_initial_schema` — Initial tables `data_sources`, `dataset_imports`, `companies`, `llps`
  2. `a3eb37044752` — Master data fields (`registered_office_address`, `nic_code`, `industrial_classification`, `raw_source_data`, `skipped_records`, `error_summary`, expanded LLP columns)
  3. `5abcde9f7356` — LLP `district` column/index, `ix_llps_roc_code`, and `dataset_imports.rejected_rows`
  4. `02c2d031952e` *(Head)* — Durable company sync checkpoint fields (`job_mode`, offset/heartbeat/pause/cancel flags), `dataset_import_batches`, and `companies` ROC/incorporation indexes

- **Verified Dataset Policy & Record Counts:**
  - **Companies (`100` rows):** Intentionally capped historical snapshot retained strictly as read-only offline fallback when `data.gov.in` is unreachable. **The full ~3.73M national company master dataset has NOT been downloaded into PostgreSQL.** Live API CIN lookups never auto-insert rows into `companies`.
  - **LLPs (`25,259` rows):** Imported locally from official MCA Tamil Nadu LLP Master Data CSV (`llp_master_data`), stored in PostgreSQL `llps` with non-destructive upserts preserving non-empty existing fields and leaving missing source names cleanly as `NULL`.
  - **Provenance Telemetry:** `2` `data_sources`, `6` `dataset_imports`, `5` `dataset_import_batches`.

- **Backup & Cloud Migration Procedure (Verified):**
  - Local PostgreSQL 19 (`cin_checker`) backed up via `pg_dump` custom format (`D:\CIN_CHECKER_BACKUPS\cin_checker_20261231_175605.dump`, `2.13 MB`, `64` TOC entries verified with `pg_restore --list`).
  - Restored non-destructively into Render PostgreSQL 18.7 (`cin-checker-db`, Singapore) at Alembic head `02c2d031952e`, verified at exact row parity (`companies=100`, `llps=25259`, `data_sources=2`, `dataset_imports=6`, `dataset_import_batches=5`), `28` indexes, `54` constraints, and `4` foreign keys. Local database and backup were preserved untouched.

---

## 4. External API Integration & Validation Engine

- **Official CIN Source (`data.gov.in`):**
  - Resource: Registrars of Companies (RoC)-wise Company Master Data (`https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a`), returning 16 canonical fields (`CIN`, `CompanyName`, `CompanyROCcode`, `CompanyCategory`, `CompanySubCategory`, `CompanyClass`, `AuthorizedCapital`, `PaidupCapital`, `CompanyRegistrationdate_date`, `Registered_Office_Address`, `Listingstatus`, `CompanyStatus`, `CompanyStateCode`, `CompanyIndian/Foreign Company`, `nic_code`, `CompanyIndustrialClassification`).
  - Requests include required header `User-Agent: CIN-LLPIN-Checker/1.0`, exact uppercase filter `filters[CIN]=<CIN>`, timeout `DATA_GOV_LIVE_LOOKUP_TIMEOUT` (`15s`), retry count `DATA_GOV_LIVE_LOOKUP_RETRIES` (`3`), exponential backoff with HTTP `429 Retry-After` awareness, and thread-safe interval throttling (`_throttle_lock` with `DATA_GOV_MIN_INTERVAL_SECONDS=0.15`).
  - **Key Redaction (`sanitize_secret`):** Strips both raw key substrings and `api-key=...` URL query parameters from all raised exceptions or logs.
- **Validation Rules (`cin_validator.py`, `llpin_validator.py`, `identifier_service.py`):**
  - **CIN (21 chars):** Position 1 (`L`/`U`), 2–6 (numeric NIC), 7–8 (40 recognized state/ROC codes including legacy `DD`, `OR`, `TG`, `UR`, plus lookalike hints like `CG`→`CT`, `UK`→`UT`/`UR`, `BH`→`BR`), 9–12 (`1850`–current year), 13–15 (12 mapped category descriptions via `COMPANY_TYPES`; unmapped alphabetic 3-letter codes remain **structurally valid** with a transparency warning), 16–21 (6-digit sequence).
  - **LLPIN (7 chars normalized `AAA-1234`):** 3 letters + optional `-`/space + 4 digits. Decoded metadata explicitly notes that listing status, state, incorporation year, and company type are **not encoded** in an LLPIN.
- **Bulk Validation Concurrency:** `bulk_lookup_records()` deduplicates unique valid CINs, runs up to `BULK_VALIDATE_LIVE_CIN_LIMIT` (`25` default) concurrently using `ThreadPoolExecutor(max_workers=min(4, len(live_cins)))` with per-worker Flask app contexts and `db.session.remove()` cleanup, falls back on local `companies` only on overflow or API failure, and fetches all LLPIN variants (`AAA-1234` / `AAA1234`) in one batched SQL query.
- **Why Bulk Company Import Remains Disabled (`COMPANY_BULK_IMPORT_ENABLED=false`):**
  - Syncing `3,738,721` records at empirically observed paginated API throughput (`~11 records/sec`, `~15.5s` per 100 rows / `~45.4s` per 500 rows) would require multi-day continuous ingestion, bloat PostgreSQL storage unnecessarily, risk rate-limit saturation on `data.gov.in`, and quickly grow stale relative to live queries. Switching CIN verification to live `filters[CIN]` lookup (commit `c9c8a63`) keeps storage small and eliminates unnecessary sync jobs while retaining a pause/cancel kill switch (`POST /api/v1/import/company-master/pause` / `/cancel`).

---

## 5. Deployment Architecture & Verification Boundary

### Cloud Architecture Targets

1. **Managed PostgreSQL (`cin-checker-db` on Render — Singapore):**
   - Hosts `cin_checker` on PostgreSQL 18.7 (`02c2d031952e` head) with TLS (`sslmode=require`).
   - Accessed cleanly by serverless Flask containers via external SSL URL.
2. **Full-Stack Vercel Services ([`vercel.json`](vercel.json)):**
   - **Canonical Services Mode:** Root [`vercel.json`](vercel.json) validates against `https://openapi.vercel.sh/vercel.json` and defines **exactly two services** (earlier redundant root `api/index.py`, root `requirements.txt`, and root `.python-version` were removed in `bb2ca31` to eliminate 3-app duplicate detection):
     - `frontend`: `root: "frontend"`, `framework: "vite"`, `installCommand: "npm ci"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`
     - `backend`: `root: "backend"`, `framework: "flask"`, `entrypoint: "run.py"`, `functions["**"]` (`maxDuration: 60`, `excludeFiles` omitting `venv`, `tests`, caches, `.env*`), Python `3.12` via [`backend/.python-version`](backend/.python-version)
   - **Top-Level Rewrites & Same-Origin API:** `/api/(.*)` routes to `{ "service": "backend" }`, SPA routes `/((?!api/|assets/|.*\..*).*)` rewrite to `{ "service": "frontend", "path": "/index.html" }`, and static assets fall back via `/(.*)` to `{ "service": "frontend" }`. No `services.frontend.bindings` are needed because `api.js` issues same-origin `/api/v1` requests.
   - **Serverless Connection Pooling:** When `VERCEL` env var is present, [`backend/config.py`](backend/config.py) switches SQLAlchemy from persistent pooling to `NullPool` so frozen serverless workers never exhaust Render connection limits, and appends `VERCEL_URL` / `VERCEL_BRANCH_URL` / `VERCEL_PROJECT_PRODUCTION_URL` to CORS origins. `.vercelignore` excludes local virtualenvs, `node_modules`, caches, dumps, and `.env*`.
3. **Optional Alternative WSGI Hosting Preserved:** [`render.yaml`](render.yaml), [`backend/Dockerfile`](backend/Dockerfile), and [`backend/Procfile`](backend/Procfile) remain in the repository for traditional always-on Gunicorn deployment (`flask db upgrade && gunicorn --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:$PORT run:app`).

### Strict Verification Status Boundary

| Deployment Milestone | Actual Status | Evidence |
| :--- | :--- | :--- |
| Vercel Services (`vercel.json`), Docker/Render/Koyeb configs prepared | **Completed** | [`vercel.json`](vercel.json), `render.yaml`, `Dockerfile`, `Procfile` |
| Configuration validated against `openapi.vercel.sh` & committed/pushed | **Completed** | Verified in session (`bb2ca31` on `feature/data-integration-dashboard`) |
| Render PostgreSQL backup, migration & row-parity verification | **Completed** | `companies=100`, `llps=25259`, Alembic head `02c2d031952e` |
| Canonical `backend/run.py` under `VERCEL=1` + `NullPool` against Render DB | **Completed Locally** | `/api/v1/health`, CIN, LLPIN (`AAY-4691`), `/stats`, `/validate` tested read-only (`200 OK`) |
| Live public Vercel project deployment & public URL verification | **Pending User Action** | No Vercel CLI session configured locally; deploy via Vercel Dashboard and test live URL |

---

## 6. Environment Variables Reference

All secrets live strictly in server-side environment variables or untracked local `.env` files (`backend/.env` and `frontend/.env` are excluded via [`.gitignore`](.gitignore) and [`.vercelignore`](.vercelignore)). **No secret values are stored here.** See [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example).

### Backend Environment Variables

| Variable | Required? | Default (Code / Example) | Purpose |
| :--- | :--- | :--- | :--- |
| `FLASK_ENV` | Recommended | `development` (`production` when `VERCEL=1`) | Selects `DevelopmentConfig` vs `ProductionConfig` (`DEBUG=False`) |
| `FLASK_APP` | CLI / Render | `run.py` | Flask CLI entrypoint for `flask db upgrade` |
| `DATABASE_URL` | **Required** | `postgresql+psycopg://localhost:5432/cin_checker` | PostgreSQL URI; normalized to `postgresql+psycopg://` with `sslmode=require` on remote FQDNs |
| `SECRET_KEY` | **Required** | Random fallback per process | Flask session / security key (set explicitly in production) |
| `DATA_GOV_API_KEY` | **Required (for CIN)** | `""` | Server-side API key for live `data.gov.in` RoC Company Master Data queries |
| `DATA_GOV_API_BASE_URL` | Recommended | `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` | Official `data.gov.in` dataset endpoint URL |
| `COMPANY_BULK_IMPORT_ENABLED` | Recommended | `false` | Safety kill switch keeping bulk CIN downloads disabled (`false` in production) |
| `ADMIN_IMPORT_TOKEN` | **Required in Prod** | `""` | Header secret (`X-Admin-Token` or Bearer) guarding `/api/v1/import/*` admin routes |
| `BULK_VALIDATE_LIVE_CIN_LIMIT` | Optional | `25` | Max unique CINs queried live per `/api/v1/validate` request (concurrent cap) |
| `DATA_GOV_LIVE_LOOKUP_TIMEOUT` | Optional | `15` | Upstream HTTP timeout (seconds, min clamped `5`) for live CIN requests |
| `DATA_GOV_LIVE_LOOKUP_RETRIES` | Optional | `3` | Retry count with backoff for temporary live API errors/timeouts |
| `DATA_GOV_MIN_INTERVAL_SECONDS` | Optional | `0.15` | Thread-synchronized minimum delay (seconds) between `data.gov.in` requests |
| `LOG_LEVEL` | Optional | `INFO` | Python root logger verbosity (`INFO`, `WARNING`, `DEBUG`) |
| `FRONTEND_URL` | Optional (CORS) | `http://localhost:5173` (+ `VERCEL*` URLs on Vercel) | Comma-separated allowed CORS origins for `/api/*` |
| `MAX_UPLOAD_FILE_BYTES` / `MAX_CONTENT_LENGTH` | Optional | `26214400` (`25 MB`) / `27262976` (`26 MB`) | Admin CSV/XLSX upload byte limits (`routes/imports.py` & Flask multipart cap) |
| `MAX_UPLOAD_ROWS` | Optional | `100000` | Max rows accepted per uploaded admin CSV/XLSX dataset |

### Frontend Environment Variable

| Variable | Required? | Default Behavior | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | Optional | Same-origin `/api/v1` on non-localhost domains; `http://localhost:5000/api/v1` locally | Explicit API base URL override when frontend & backend are hosted on separate origins |

---

## 7. Development & Testing History

### Verified Automated & Integration Test Baseline (Latest Verification)

- **Shared Validation Sync (`scripts/sync_validation_rules.py --check`):** Verified exact parity across root [`validation_rules.json`](validation_rules.json), `backend/app/utils/validation_rules.json`, and `frontend/src/utils/validation_rules.json` (`40` state codes incl. legacy, `12` company categories, `MIN_INCORPORATION_YEAR=1850`).
- **Backend Unit, API & Integration Tests (`d:\CIN CHECKER\backend\venv\Scripts\pytest -v`):**
  - **Result:** **`74 passed`**, zero skipped or failed tests across `15` test modules (adding `test_validation_rules_sync.py` covering shared rule sync, `BAD-CIN` generic-unknown heuristic fix, security headers `X-Content-Type-Options`/`X-Frame-Options`/`Referrer-Policy`, double-CIN hint, and Tamil Nadu LLP coverage disclosures).
- **Frontend Unit, UI Interaction, Lint & Build Checks (`d:\CIN CHECKER\frontend`):**
  - `npm test` (`vitest run` on Vitest `4.1.12` with `happy-dom` environment): **`5` test files passed, `34` tests passed** (including `BAD-CIN` heuristic regression, WCAG `Escape`-dismissible right-aligned `AAY-4691` tooltip, Tamil Nadu coverage disclosure, and `Stop` cancellation / stale-response guard).
  - `npm run lint` (`eslint .`): **passed (`0` errors)**.
  - `npm run build` (`vite build`): **built cleanly** (`dist/index.html`, CSS/JS production assets emitted).
- **Dependency Security Audit (`pip` OSV + `npm audit`):**
  - Backend PyPI OSV scan + `pip check`: **`33` packages checked, `0` known vulnerabilities**, `No broken requirements found`.
  - Frontend `npm audit --omit=dev`: **`0` vulnerabilities** across all shipped production packages; Vitest active environment switched to `happy-dom@21.0.4` (`0` critical/moderate CVEs; `2` high dev-only notices remain only from `vitest`'s optional `jsdom@26`/`parse5` peer retained in lockfile under `Node v20.18.0`).
- **Measured Throughput Benchmarks (`POST /api/v1/validate`):**
  - *PostgreSQL LLP batch (`5`–`200` real indexed LLPINs + invalid control):* `5` -> `106.9 ms`, `25` -> `95.4 ms`, `50` -> `83.4 ms`, `100` -> `86.6 ms`, `200` -> `106.8 ms` (near-constant batched SQL lookup).
  - *Live `data.gov.in` API CIN batch (`5` identifiers: `3` unique live CINs + `1` duplicate + `1` `BAD-CIN`):* `2926.4 ms` over persistent HTTP keep-alive session.
  - *Controlled `0.15s`-throttled / `50ms`-RTT `ThreadPoolExecutor(max_workers=6)` CIN simulation (`CIN_CHUNK_SIZE=15`):* `5` -> `653.0 ms` (`1` chunk), `25` -> `3,753.5 ms` (`2` chunks), `50` -> `7,496.7 ms` (`4` chunks), `100` -> `15,001.9 ms` (`7` chunks), `200` -> `29,998.2 ms` (`14` chunks — saturating the `0.15s` provider spacing floor cleanly).
- **Live Browser Desktop & Mobile QA (`1440×900` Desktop & `390×844` Mobile):**
  - Verified live on `http://localhost:5173/` against local Flask API (`http://127.0.0.1:5000`) with zero console errors: empty guard, client-side invalid guard, single CIN + decoded structure, `AAY-4691` missing-name banner + inline badge + accessible `(i)` tooltip, 7-row mixed batch (`BAD-CIN`=`UNKNOWN`, `AAA-0037`=`Strike Off`, `ZZZ-9999`=`No match`, filter pills, CSV export), `255`-item limit warning, mobile stacked cards cleanly fitting single-line `L17110MH1973PLC019786`, and `/guide` mobile table isolation (`html` width `375.20px <= 390px`, zero page horizontal scroll).
- **Live Read-Only Canonical Entrypoint + Render PostgreSQL Verification:**
  - Verified [`backend/run.py`](backend/run.py) directly under `VERCEL=1`, `NullPool`, `psycopg` driver, `DEBUG=False`, and `COMPANY_BULK_IMPORT_ENABLED=False` connected to Render `cin-checker-db` (`cin_checker`): `GET /api/v1/health` (`200`), `GET /api/v1/companies/L17110MH1973PLC019786` (`200`), `GET /api/v1/llps/AAY-4691` (`200`), `GET /api/v1/stats` (`200`), `POST /api/v1/validate` (`200`).
- **Historical Context Distinction:**
  - Earlier workspace steps documented in user attachments inside `ai-chats/attachments/Pasted text*.txt` (such as reading `C:\Users\HP\Downloads\llp_master_data_2026-12-31.csv`, initial 45-test/48-test runs, and empirical bulk download timing on the local machine) represent earlier session checkpoints leading up to the current verified baseline above; local file inspection of external `Downloads` paths outside this repository is noted as prior user-session context rather than re-executed in the final documentation check.

---

## 8. AI-Assisted Development Log (Chronological Engineering Record)

The complete Git history on `feature/data-integration-dashboard` traces the exact evolution of the codebase from initial full-stack scaffold through database integration, architectural pivots, UX unification, and serverless packaging:

| # | Date / Time (IST) | Commit | Milestone & Objective | Key Problem Solved & Technical Decisions | Primary Files & Verification |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `2026-12-30 20:42` | `b720cc0` | **Initial Full-Stack Foundation & Research** | Researched authoritative MCA CIN (21 chars, 40 state codes incl. legacy, non-rejection of unmapped company types) and LLPIN rules; built Flask API, initial SQLAlchemy models, Alembic `0001_initial_schema`, React/Vite UI, CSV export, docs, and unit tests. | `backend/app/services/*`, `backend/migrations/versions/0001_*`, `docs/*_RESEARCH.md`, `frontend/src/*` (`87` files committed on `main`) |
| 2 | `2026-12-31 10:27` | `b126c28` | **PostgreSQL & `data.gov.in` Connectivity + LLP Upload Pipeline** | Verified `data.gov.in` RoC Company API (required explicit `User-Agent: CIN-LLPIN-Checker/1.0`, reported `3,738,721` total records with 3 Nov 2023 baseline note); fixed `@`-character URL encoding in `.env`, applied Alembic `a3eb37044752`, imported initial controlled company sample, added `admin` auth guard and admin upload pipeline. | `backend/test_data_gov_api.py`, `backend/app/services/data_gov_client.py`, `file_parser.py`, `llp_import_service.py`, `app/utils/auth.py` |
| 3 | `2026-12-31 12:53` | `a44f309` | **Multipart Upload Fix & `25,259` MCA LLP Dataset Integration** | Resolved HTTP `413` upload limit blocking multi-MB CSVs by configuring `MAX_CONTENT_LENGTH` (`26 MB`) and `MAX_UPLOAD_FILE_BYTES` (`25 MB`) + FormData handling; migrated `5abcde9f7356` (`district`, `rejected_rows`), added header normalization, file preview/column mapping, nullable `llp_name` tolerance, and imported all `25,259` Tamil Nadu MCA LLP records safely without duplicate insertion. | `backend/app/routes/imports.py`, `llp_import_service.py`, `file_parser.py`, `5abcde9f7356_*.py` |
| 4 | `2026-12-31 13:17` | `d73e458` | **Durable Resumable Company Sync Engine & Batch Telemetry** | Built checkpointed paginated sync worker (`dataset_import_batches`, migration `02c2d031952e`) supporting pause/resume/cancel/retry across offsets without restarting at `0`. Kept DB integrity guarded when empirical throughput measured ~`11` records/sec against ~3.73M rows. | `backend/app/services/company_import_job_service.py`, `02c2d031952e_*.py`, `frontend/src/components/CompanyApiImportPanel.jsx` |
| 5 | `2026-12-31 13:44` | `c9c8a63` | **Architecture Pivot: Live `data.gov.in` CIN Lookup** | Stopped bulk downloading millions of CIN rows; switched CIN checks to live `filters[CIN]` queries without auto-persisting responses, preserved existing `100` local `companies` rows purely as outage fallback, preserved `25,259` LLP rows, and defaulted `COMPANY_BULK_IMPORT_ENABLED=false` kill switch. | `backend/app/services/data_gov_client.py`, `lookup_service.py`, `routes/companies.py`, `routes/imports.py` |
| 6 | `2026-12-31 14:49` | `908f2de` | **Public UI Streamlining & Concurrent Bulk CIN Lookup** | Removed internal dataset-import dashboards/routes from the public React SPA while retaining protected backend admin endpoints; redesigned public verification interface (`/`, `/guide`) and added bounded `ThreadPoolExecutor` + `_throttle_lock` concurrent live CIN lookups inside `/api/v1/validate`. | `frontend/src/pages/VerifyPage.jsx`, `GuidePage.jsx`, `BulkResultsPanel.jsx`, `EntityDetailsPanel.jsx`, `backend/tests/test_bulk_concurrent.py` |
| 7 | `2026-12-31 15:02` | `475919a` | **Universal Input Consolidation & Missing Entity Name Fix (`AAY-4691`)** | Merged separate CIN/LLPIN/Bulk tabs into one automatic universal input detecting mixed inputs seamlessly; decoupled `verification_status` (`RECORD_FOUND` / `NAME_UNAVAILABLE` / `NO_MATCH` / `INVALID_INPUT` / `LOOKUP_FAILED`) from registration status (`Active`), resolving contradictory `"No matching record"` + `"Active"` display on `AAY-4691`. | `frontend/src/hooks/useVerification.js`, `verificationStatus.js`, `backend/app/schemas/response.py`, `test_postgres_integration.py` |
| 8 | `2026-12-31 15:15` | `67f3b33` | **Submission Structure & Documentation Standardization** | Added `ai-chats/README.md`, `SUBMISSION_CHECKLIST.md`, refined `.gitignore` against `.dump`/`.bak`/`.sql.gz`, and updated `README.md` with accurate limitations and deliverables. | `SUBMISSION_CHECKLIST.md`, `ai-chats/README.md`, `.gitignore`, `README.md` |
| 9 | `2026-12-31 17:40` | `f9191c9` | **Render PostgreSQL Compatibility & Python `3.12` Pin** | Normalized `postgres://` / `postgresql://` into `postgresql+psycopg://` in `config.py`, pinned `backend/.python-version` to `3.12`, and verified local backup (`pg_dump`) + atomic restore/parity onto Render PostgreSQL 18.7 (`cin-checker-db`). | `backend/config.py`, `backend/.python-version`, `backend/tests/test_config_db_url.py` |
| 10 | `2026-12-31 17:58` | `c6bd9a7` | **Render Web Service Blueprint** | Added `render.yaml` (`rootDir: backend`, `flask db upgrade && gunicorn ...`, health check `/api/v1/health`) and `FLASK_APP=run.py` in `.env.example`. | `render.yaml`, `backend/.env.example` |
| 11 | `2026-12-31 18:19` | `0c4ff36` | **Koyeb Containerization & External SSL Enforcement** | Added `backend/Dockerfile`, `.dockerignore`, `backend/Procfile`, trailing-slash CORS normalization, and automatic `?sslmode=require` injection for external PostgreSQL hosts. | `backend/Dockerfile`, `.dockerignore`, `backend/Procfile`, `backend/config.py` |
| 12 | `2026-12-31 18:47` | `c90feac` | **Initial Single-Project Vercel Configuration** | Added `NullPool` on `VERCEL=1`, `VERCEL*` CORS origins, same-origin `/api/v1` resolution in `api.js`, `.vercelignore`, and initial `api/index.py` + root `vercel.json`. | `frontend/src/services/api.js`, `.vercelignore`, `backend/config.py`, `frontend/src/tests/api.test.js` |
| 13 | `2026-12-31 19:38` | `bb2ca31` | **Official Vercel Services Migration & Cleanup** | Replaced duplicate root wrappers (`api/index.py`, root `requirements.txt`, root `.python-version`) with two-service root `vercel.json` (`services.frontend` Vite + `services.backend` Flask `run.py` + top-level rewrites), fixed `VERCEL=1` `FLASK_ENV` load order in `backend/run.py`, validated against `openapi.vercel.sh/vercel.json`, and smoke-tested live against Render DB (`70` pytest + `31` Vitest pass). | `vercel.json`, `backend/run.py`, `backend/tests/test_vercel_entrypoint.py`, `README.md`, `docs/SETUP_GUIDE.md` |
| 14 | `2026-12-31 19:58` | `d12920a` | **Original Chat Archive Preservation (`ai-chats/`)** | Extracted verbatim original ChatGPT Markdown export (`Explain CIN Checker_.md`, `343.8 KB`), 9 PNG screenshots, and text/webp attachments into `ai-chats/` while excluding the 5.4 MB raw MCA dataset CSV dump from Git. | `ai-chats/Explain CIN Checker_.md`, `ai-chats/README.md`, `SUBMISSION_CHECKLIST.md`, `README.md` |
| 15 | `2026-12-31 19:59` | `6cc0d1b` | **Engineering Chronicle & Decision Log (`AI_CHATS.md`)** | Added comprehensive Git-verified engineering chronicle, DB/API/deployment architecture reference, and chronological decision index distinct from the verbatim archive. | `AI_CHATS.md` |
| 16 | `2026-12-31 20:49` | `5053af8` | **Validation Sync, Throughput, Coverage & Mobile Polish** | Shared `validation_rules.json` via `sync_validation_rules.py`, fixed `BAD-CIN` heuristic (`UNKNOWN`), added HTTP keep-alive & lock-free throttle + `CIN_CHUNK_SIZE=15`/`LLPIN_CHUNK_SIZE=100`, added TN 25,259 coverage notices, fixed `/guide` mobile Grid overflow, added `docs/DEMO_SCRIPT.md`, and upgraded Vitest `4.1.12`. | `validation_rules.json`, `scripts/sync_validation_rules.py`, `backend/app/*`, `frontend/src/*`, `docs/DEMO_SCRIPT.md` |

---

## 9. Current Project Status & Future Roadmap

### Completed & Verified Work
- Full-stack universal CIN/LLPIN/mixed batch verification platform (`frontend/` + `backend/`).
- Live `data.gov.in` RoC Company API lookup with secret sanitization, rate throttling, exponential backoff, concurrent bulk handling, and read-only local fallback (`100` company snapshot rows).
- Local PostgreSQL (`cin_checker`) + Render PostgreSQL 18.7 (`cin-checker-db`) holding **`25,259` MCA LLP records** with all `4` Alembic migrations applied and verified at parity.
- Comprehensive verification suites (`70` backend pytest cases, `31` frontend Vitest cases, ESLint clean, Vite production build clean).
- Vercel Services (`vercel.json`) and alternative WSGI configurations committed and pushed cleanly to `feature/data-integration-dashboard`.
- Original unedited ChatGPT session export (`Explain CIN Checker_.md`) and safe media/text attachments organized in [`ai-chats/`](ai-chats/README.md).

### Remaining Manual Tasks Before Final Submission
- **Deploy Publicly on Vercel:** Connect `Thirumugilathavan/CIIN-CHECKER` (`feature/data-integration-dashboard`, Root Directory `.`, Free Hobby Plan) in Vercel Dashboard, configure required environment variables (`DATABASE_URL`, `SECRET_KEY`, `DATA_GOV_API_KEY`, `ADMIN_IMPORT_TOKEN`, `COMPANY_BULK_IMPORT_ENABLED=false`), trigger deployment, and verify live public URL endpoints (`/`, `/guide`, `/api/v1/health`, `/api/v1/companies/<cin>`, `/api/v1/llps/<llpin>`).
- **Update Final Placeholders:** Insert the verified live URL and walkthrough demonstration video link into [`README.md`](README.md) and [`SUBMISSION_CHECKLIST.md`](SUBMISSION_CHECKLIST.md).
- **Branch Finalization:** Merge `feature/data-integration-dashboard` into `main` only when explicitly reviewed and approved.

### Known Limitations & Security Notes
- **Data Freshness:** `data.gov.in` company master snapshots note historical baseline coverage through **3 November 2023**; LLP records currently represent the imported **25,259** Tamil Nadu MCA LLP snapshot rather than every Indian state. Returning `No match` is not legal proof of non-registration on live MCA V3 portals.
- **Serverless Payload Ceiling:** Vercel Functions impose a `4.5 MB` HTTP payload cap. Public JSON single/bulk verification stays tiny (`< 50 KB`), whereas large administrative CSV/XLSX dataset uploads (`> 4.5 MB`) require running the Flask API directly (locally or via `render.yaml` / `Dockerfile`).
- **Batch Limits:** Frontend enforces `MAX_BULK_IDENTIFIERS = 250` per UI submission without silent truncation; backend enforces `MAX_BULK_IDENTIFIERS = 500` and `BULK_VALIDATE_LIVE_CIN_LIMIT = 25` live upstream lookups per HTTP call.
- **Admin Endpoint Guard:** Keep `ADMIN_IMPORT_TOKEN` configured whenever deployed publicly so `/api/v1/import/*` routes reject unauthenticated calls (`403`) even if accidentally targeted.

### Recommended Next Engineering Steps
1. Verify live Vercel deployment telemetry (`vercel.com` runtime logs, cold-start latency against Singapore Render PostgreSQL, HTTP `200` on `/api/v1/health` and UI verification flows).
2. Add optional multi-state MCA LLP dataset imports through an authenticated admin CLI or WSGI host when expanding geographical coverage beyond Tamil Nadu.
3. Consider adding an external synthetic uptime monitor (e.g., `/api/v1/health`) and CI GitHub Actions workflow running `pytest`, `vitest run`, `eslint`, and `vite build` on pull requests.
