# CIN & LLPIN Checker

A full-stack verification platform for Indian **Corporate Identification Numbers (CIN)** and **Limited Liability Partnership Identification Numbers (LLPIN)**. The application validates syntax cleanly against Ministry of Corporate Affairs (MCA) identifier rules, decodes CIN attributes, queries official `data.gov.in` RoC Company Master Data live for companies, retrieves local MCA LLP records from PostgreSQL, and presents clear, transparent verification outcomes for both single lookups and mixed multi-identifier batches.

```text
React SPA (Vite + React Router) ──▶ Flask REST API (CORS + Rate Throttling) ──┬──▶ data.gov.in Live API (CIN)
                                                                              └──▶ PostgreSQL (LLPs + Offline Fallback)
```

---

## Table of Contents

1. [Problem Statement & Objectives](#problem-statement--objectives)
2. [Repository Structure](#repository-structure)
3. [Main Features](#main-features)
4. [Technology Stack](#technology-stack)
5. [Verification Workflows & Architecture](#verification-workflows--architecture)
6. [API Integration & Endpoints](#api-integration--endpoints)
7. [Database Architecture](#database-architecture)
8. [Installation & Local Setup](#installation--local-setup)
9. [Environment Configuration](#environment-configuration)
10. [Running Locally, Testing & Build](#running-locally-testing--build)
11. [Deployment Guide](#deployment-guide)
12. [Data Coverage & Important Limitations](#data-coverage--important-limitations)
13. [Submission Deliverables](#submission-deliverables)

---

## Problem Statement & Objectives

Chartered Accountants, Company Secretaries, legal counsel, compliance analysts, and business owners frequently verify company and LLP identifiers obtained from invoices, contracts, KYC forms, and spreadsheets. Common pain points include manual mode switching between CIN, LLPIN, and batch tools, cryptic regex rejections for unfamiliar company codes, slow repeated lookups for duplicate entries, and ambiguous statuses when source registry fields (such as an LLP name) are missing or records are absent.

**Objectives:**
- Provide a **single universal input interface** that automatically recognizes single CINs, single LLPINs, or mixed multi-identifier batches without requiring users to toggle tabs manually.
- Enforce accurate, position-aware local format validation prior to making external API requests, without rejecting structurally valid CINs that use unmapped 3-letter company category codes.
- Pair live official `data.gov.in` company retrieval (without bulk-storing millions of rows) with local PostgreSQL LLP lookup (`25,259` MCA records).
- Separate **Verification Status** (`Record found`, `Name unavailable`, `No match`, `Invalid input`, `Lookup failed`) cleanly from entity **Registration Status** (`Active`, `Strike Off`, etc.) and handle missing source names transparently.

---

## Repository Structure

```text
CIIN-CHECKER/
├── frontend/                     # React 19 + Vite public verification web app
│   ├── public/
│   └── src/
│       ├── components/           # Navbar, EntityDetailsPanel, BulkResultsPanel, ErrorMessage, LoadingSpinner
│       ├── hooks/                # useVerification (unified detection, chunking, AbortController)
│       ├── pages/                # VerifyPage (/), GuidePage (/guide), NotFound (404)
│       ├── services/             # Axios API client & safe public error normalization
│       ├── styles/               # global.css, dashboard.css, components.css, responsive.css
│       ├── tests/                # Vitest + React Testing Library test suites
│       └── utils/                # validators.js, verificationStatus.js, exportCSV.js, formatters.js
├── backend/                      # Flask 3 REST API, validators, data.gov.in client, PostgreSQL ORM
│   ├── app/
│   │   ├── models/               # SQLAlchemy models (Company, LLP, DataSource, DatasetImport, Batch)
│   │   ├── routes/               # health, companies, llps, validation, stats, imports (admin)
│   │   ├── schemas/              # Unified JSON response & verification_status builders
│   │   ├── services/             # cin_validator, llpin_validator, data_gov_client, lookup & import services
│   │   └── utils/                # state_codes (40 codes incl. legacy), company_types, admin auth guard
│   ├── migrations/               # Flask-Migrate / Alembic schema migrations
│   └── tests/                    # Pytest unit, API, and PostgreSQL integration suites
├── database/                     # Reference SQL schema (schema.sql) and unseeded template (sample_data.sql)
├── docs/                         # API, database, setup, and MCA format research documentation
├── ai-chats/                     # Original unedited AI conversation Markdown export & assets
│   ├── Explain CIN Checker_.md
│   └── README.md
├── vercel.json                   # Vercel Services config (frontend Vite + backend Flask + top-level rewrites)
├── .vercelignore                 # Excludes local .env files, venv, node_modules & test artifacts
├── SUBMISSION_CHECKLIST.md       # Final evaluation deliverables checklist
├── .gitignore                    # Excludes .env files, venv, node_modules, dist, logs, and local DB artifacts
└── README.md                     # Project overview and setup guide
```

---

## Main Features

- **Single Universal Input Card:** `"Verify your company or LLP"` accepts a single CIN, a single LLPIN, or mixed batches separated by newlines, commas, semicolons, tabs, or reliable spacing. Real-time detection displays live counts such as `"1 CIN detected"`, `"1 LLPIN detected"`, or `"5 identifiers detected: 3 CINs and 2 LLPINs"`.
- **Pre-Request Validation & Smart Error Messaging:**
  - Empty submit shows `"Please enter a CIN or LLPIN to continue."` and focuses the input without calling the backend.
  - Malformed CINs/LLPINs are flagged locally before API requests with field-level reasons and examples.
  - Oversized pastes (> `250` identifiers in the frontend UI) warn clearly without truncating user text or firing partial API requests.
- **Mixed Bulk Processing & Deduplication:** Deduplicates identical normalized valid identifiers prior to API/DB queries, preserves every user-submitted row in original order with duplicate counters, and verifies via chunked progress with cancellation (**Stop**).
- **Transparent Status & Missing-Name Handling:**
  - Distinguishes `Record found`, `Name unavailable` (shown alongside `Record found` and actual stored registration status, e.g., `AAY-4691` renders `"LLP name not available in source dataset"` + `"Active"`), `No match`, `Invalid input`, and `Lookup failed`.
  - Records that do not match (`No match`) never show fake registration statuses or `"View Details"` buttons.
- **Responsive Design & Safe Exports:** 6-column desktop/laptop table transitions into stacked mobile cards under `768px` (`360px`–`1440px` friendly); supports status filter pills (`All`, `Verified / Record found`, `No Match`, `Invalid`, `Failed`), text search, expandable entity details, and formula-safe RFC 4180 CSV export.
- **Clean Public Surface:** Administrative import endpoints remain intact in the backend behind `require_admin_access`, while internal dataset-import dashboards, database diagnostics, and batch logs are completely omitted from the public React frontend.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router DOM 7, Axios, Lucide React, CSS3 |
| **Backend** | Python 3, Flask 3, Flask-SQLAlchemy, Flask-Migrate (Alembic), Flask-CORS, SQLAlchemy 2, psycopg 3 (`psycopg[binary]`), python-dotenv, requests, openpyxl, Gunicorn |
| **Database** | PostgreSQL (`cin_checker`) |
| **Testing & Quality** | Pytest (backend + PostgreSQL integration), Vitest 3 + React Testing Library + jsdom (frontend), ESLint 9 |

---

## Verification Workflows & Architecture

### 1. CIN Verification Workflow (Live `data.gov.in` API)
1. **Local Parse & Decode:** Normalizes case/whitespace and validates 21-character CIN positions: `[L/U]` listing indicator, 5-digit NIC code, 2-letter MCA state/ROC code (40 recognized including legacy `OR`, `UR`, `DD`, `TG`), incorporation year (`1850`–present), 3-letter company category (`PTC`, `PLC`, `OPC`, `GOI`, `SGC`, `FTC`, `NPL`, etc., accepting unmapped 3-letter codes with a warning), and 6-digit registration sequence.
2. **Live Lookup:** Queries `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` using exact uppercase `filters[CIN]=<CIN>` and explicit header `User-Agent: CIN-LLPIN-Checker/1.0`, with exponential backoff retries (`DATA_GOV_LIVE_LOOKUP_RETRIES`) and request rate throttling (`DATA_GOV_MIN_INTERVAL_SECONDS`).
3. **No Auto-Persistence Policy:** Live API responses are returned to the client without being cached/saved into PostgreSQL; bulk CIN downloads are disabled (`COMPANY_BULK_IMPORT_ENABLED=false`). Preserved local `companies` snapshot rows (`100` rows) act strictly as read-only offline fallback during API outages (`is_fallback: true`).

### 2. LLPIN Verification Workflow (PostgreSQL `llps`)
1. **Local Validation:** Validates domestic MCA LLPIN syntax (`3` letters + optional hyphen/space separator + `4` digits) independently of CIN rules and normalizes to canonical `AAA-1234`. Clearly notes that state, incorporation year, and listing status are **not** encoded in an LLPIN string.
2. **PostgreSQL Lookup:** Queries indexed `llps.llpin` across canonical and compact forms, surfacing nullable `llp_name` gracefully as `"LLP name not available in source dataset"` when missing in the source MCA dataset while displaying actual stored registration fields (`llp_status`, `incorporation_date`, `roc_code`, `registered_state`, `district`, `industrial_activity`, `registered_office_address`).

### 3. Universal & Mixed Bulk Workflow (`/api/v1/validate`)
1. Frontend parses tokens cleanly across newlines, commas, semicolons, tabs, and reliable spaces without splitting spaced LLPINs (`AAA 1234`).
2. Unique valid LLPINs (chunks of 50) and unique valid CINs (chunks of 5) are dispatched sequentially to `POST /api/v1/validate` (backend supports up to 500 identifiers per payload and runs concurrent live CIN lookups via `ThreadPoolExecutor(max_workers=4)` up to `BULK_VALIDATE_LIVE_CIN_LIMIT=25`, synchronized by `_throttle_lock`).

---

## API Integration & Endpoints

See [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md) for complete payloads.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Application status, PostgreSQL ping, and non-secret readiness flags |
| `GET` | `/api/v1/companies/<cin>` | Live CIN format check + `data.gov.in` lookup (with local snapshot fallback on outage) |
| `GET` | `/api/v1/llps/<llpin>` | LLPIN normalization + PostgreSQL `llps` lookup |
| `POST` | `/api/v1/validate` | Mixed CIN/LLPIN structural validation and concurrent/batched lookup (max `500`/request) |
| `GET`/`POST` | `/api/v1/stats`, `/api/v1/imports*`, `/api/v1/import/*` | Preserved administrative endpoints (protected by `require_admin_access`, not exposed in public UI) |

CORS is restricted to `/api/*` using origins configured in `FRONTEND_URL` (supporting comma-separated deployment origins).

---

## Database Architecture

PostgreSQL database `cin_checker` managed with Flask-Migrate / Alembic (`0001_initial_schema` → `02c2d031952e`), documented further in [`docs/DATABASE_DOCUMENTATION.md`](docs/DATABASE_DOCUMENTATION.md) and [`database/schema.sql`](database/schema.sql):

- **`companies`**: Stores 21-char unique `cin` and 16 official `data.gov.in` fields (kept read-only for offline fallback when live API is unavailable).
- **`llps`**: Stores unique `llpin` (`VARCHAR(30)`), nullable `llp_name`, `llp_status`, `incorporation_date`, `registered_state`, `district`, `roc_code`, `registered_office_address`, `obligation_of_contribution`, partner counts, `industrial_activity`, and source provenance.
- **`data_sources`**, **`dataset_imports`**, **`dataset_import_batches`**: Track dataset provenance, manual MCA LLP CSV/XLSX imports, rejected rows, and batch execution checkpoints.

---

## Installation & Local Setup

Full Windows setup instructions are in [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md).

### Prerequisites
- Python 3.10+
- Node.js 20+ & npm
- PostgreSQL 14+ (create an empty database named `cin_checker`)

### 1. Backend Setup
```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
```
Update `backend/.env` with your local `DATABASE_URL` (URL-encode special password characters such as `@` as `%40`), `SECRET_KEY`, and `DATA_GOV_API_KEY`. Then apply migrations:
```powershell
$env:FLASK_APP = "run.py"
flask db upgrade
# Optional: inspect counts or import an official local MCA LLP CSV into an empty PostgreSQL DB
# flask dataset-status
# flask import-llps --file "C:\path\to\llp_master_data.csv"
python run.py
```

### 2. Frontend Setup
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```
Open http://localhost:5173 in your browser.

---

## Environment Configuration

### Backend (`backend/.env.example`)
- `SECRET_KEY`: Flask application secret key
- `DATABASE_URL`: PostgreSQL URI (`postgresql+psycopg://username:password@localhost:5432/cin_checker`)
- `FRONTEND_URL`: Comma-separated allowed CORS origins (e.g., `http://localhost:5173` or deployed frontend URL)
- `FLASK_ENV`: `development` or `production`
- `DATA_GOV_API_KEY` / `DATA_GOV_API_BASE_URL`: Official `data.gov.in` credentials & resource endpoint (`4dbe5667-7b6b-41d7-82af-211562424d9a`)
- `COMPANY_BULK_IMPORT_ENABLED`: Keep `false` to prevent accidental bulk CIN ingestion
- `DATA_GOV_LIVE_LOOKUP_TIMEOUT`, `DATA_GOV_LIVE_LOOKUP_RETRIES`, `DATA_GOV_MIN_INTERVAL_SECONDS`, `BULK_VALIDATE_LIVE_CIN_LIMIT` (`25`): Controls upstream timeouts, retries, throttling, and per-batch concurrency limits
- `ADMIN_IMPORT_TOKEN`: Secret token required by administrative import endpoints in production
- `MAX_UPLOAD_FILE_BYTES`, `MAX_CONTENT_LENGTH`, `MAX_UPLOAD_ROWS`: Administrative CSV/XLSX upload limits

### Frontend (`frontend/.env.example`)
- `VITE_API_URL`: Backend REST API base URL (default `http://localhost:5000/api/v1`)

> Never commit `backend/.env`, `frontend/.env`, database dumps, or API keys.

---

## Running Locally, Testing & Build

```powershell
# Validation rule sync check (single source of truth across root, backend, and frontend)
.\backend\venv\Scripts\python scripts/sync_validation_rules.py --check

# Backend test suite (Pytest + PostgreSQL integration — 74 tests)
cd backend
.\venv\Scripts\pytest -v

# Frontend test suite (34 Vitest tests), ESLint, and production build
cd frontend
npm test
npm run lint
npm run build
```

> **Authoring Note on Validation Rules:** Edit [`validation_rules.json`](validation_rules.json) at the repository root and run `python scripts/sync_validation_rules.py` to keep `backend/app/utils/validation_rules.json` and `frontend/src/utils/validation_rules.json` synchronized while preserving isolated Vercel Services root directories.

---

## Deployment Guide

### 1. Full-Stack Vercel Services Deployment (Recommended — Free Hobby Plan)

Deploy **both** the React/Vite frontend and the canonical Flask backend inside **one Vercel project** using Vercel Services (`services.frontend` + `services.backend` in [`vercel.json`](vercel.json)) at the same origin:

- **GitHub Repository / Branch:** `https://github.com/Thirumugilathavan/CIIN-CHECKER` · `feature/data-integration-dashboard`
- **Root Directory:** `.` (repository root — leave empty / root default in Vercel Project Settings so Vercel applies root [`vercel.json`](vercel.json) to two services: `frontend` + `backend`, without detecting a duplicate root `app`)
- **Vercel Services Configuration ([`vercel.json`](vercel.json)):**
  - **`frontend` service (`root: "frontend"`):** `framework: "vite"`, `installCommand: "npm ci"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`
  - **`backend` service (`root: "backend"`):** `framework: "flask"`, `entrypoint: "run.py"` using [`backend/requirements.txt`](backend/requirements.txt) (~42 MB runtime subset, well under Vercel's 250 MB limit) and [`backend/.python-version`](backend/.python-version) (`3.12`)
  - **Top-Level Rewrites:** `/api/(.*)` → `{ "service": "backend" }`, SPA routes → `{ "service": "frontend", "path": "/index.html" }`, static fallback `/(.*)` → `{ "service": "frontend" }` (no `services.frontend.bindings` needed because the browser calls same-origin `/api/v1`)
  - **Function Timeout & Exclusions:** `maxDuration: 60` (within Hobby plan Fluid Compute limits) and `excludeFiles` omitting local venv, tests, caches, and `.env*`
  - **Serverless Connection Pooling:** [`backend/config.py`](backend/config.py) detects `VERCEL` automatically and switches SQLAlchemy to `NullPool` so frozen serverless containers never exhaust Render PostgreSQL `max_connections` (`100`).
  - **Database Policy:** Connect to your existing migrated Render PostgreSQL database (`cin-checker-db`) via its External URL with TLS (`sslmode=require` automatically enforced by `config.py`). **Do not** run automatic migrations during Vercel builds or cold starts — the database schema is already at Alembic revision `02c2d031952e (head)` with `100` CIN and `25,259` LLP records intact.

**Vercel Dashboard Deployment Steps:**
1. Open Vercel → **Add New → Project** → Import `Thirumugilathavan/CIIN-CHECKER` (Branch: `feature/data-integration-dashboard`, Free Hobby Plan).
2. Keep **Root Directory** at repository root (`.`). Vercel automatically reads [`vercel.json`](vercel.json).
3. Under **Environment Variables**, add the variables below (do not commit secrets into Git), then click **Deploy**.
4. After deployment completes, verify `GET https://<your-vercel-domain>/api/v1/health`, CIN lookup, LLPIN lookup, and UI flows cleanly.

**Required Vercel Environment Variables (Checklist — Use Your Secret Values in Vercel UI):**

| Variable | Value / Placeholder |
| :--- | :--- |
| `FLASK_ENV` | `production` |
| `DATABASE_URL` | `<RENDER_EXTERNAL_DATABASE_URL>` (`postgresql://...@...singapore-postgres.render.com/cin_checker?sslmode=require`) |
| `SECRET_KEY` | `<REPLACE_WITH_LONG_RANDOM_SECRET>` |
| `DATA_GOV_API_KEY` | `<YOUR_DATA_GOV_API_KEY>` |
| `DATA_GOV_API_BASE_URL` | `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` |
| `COMPANY_BULK_IMPORT_ENABLED` | `false` |
| `ADMIN_IMPORT_TOKEN` | `<REPLACE_WITH_STRONG_ADMIN_TOKEN>` |
| `BULK_VALIDATE_LIVE_CIN_LIMIT` | `25` |
| `DATA_GOV_LIVE_LOOKUP_TIMEOUT` | `15` |
| `DATA_GOV_LIVE_LOOKUP_RETRIES` | `3` |
| `DATA_GOV_MIN_INTERVAL_SECONDS` | `0.15` |
| `LOG_LEVEL` | `INFO` |
| `FRONTEND_URL` | *(Optional with same-origin Vercel Services routing — leave empty unless allowing additional custom origins; preview/production `VERCEL_URL` origins and same-origin requests are handled cleanly)* |

> **Frontend Routing Note:** [`frontend/src/services/api.js`](frontend/src/services/api.js) automatically targets same-origin `/api/v1` on any deployed non-localhost domain when `VITE_API_URL` is unset (so no `VITE_API_URL` setup is needed for Vercel Services deployments, while explicit `VITE_API_URL` overrides remain supported).
>
> **Vercel Platform Limit Note:** Vercel Functions enforce a `4.5 MB` HTTP request body limit. Public single and bulk verification requests (up to 250 identifiers JSON) are well under `50 KB`; large administrative `.csv`/`.xlsx` dataset uploads (`>4.5 MB`) would require direct WSGI hosting such as Render or Koyeb.

---

### 2. Alternative Backend Hosting: Koyeb / Render (Optional WSGI Setup)

For traditional always-on Gunicorn deployment (`backend/` Root Directory), use [`backend/Procfile`](backend/Procfile), [`backend/Dockerfile`](backend/Dockerfile), or [`render.yaml`](render.yaml) with:
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `flask db upgrade && gunicorn --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:$PORT run:app`
- **Health Check:** `/api/v1/health`
- Set `FRONTEND_URL` to your deployed frontend origin and `VITE_API_URL` on the frontend to the backend's `/api/v1` URL.

---

## Data Coverage & Important Limitations

- **Open-Data Freshness:** Company (`CIN`) verification queries `api.data.gov.in` RoC Company Master Data, whose portal notes historical baseline coverage through **3 November 2023** alongside dataset metadata snapshots. It is not a guaranteed live MCA V3 register.
- **LLP Geographic Coverage:** Because MCA V3 does not offer an open public REST API, LLPIN verification queries PostgreSQL's indexed **`25,259` Tamil Nadu MCA LLP** records rather than a nationwide live LLP database. Returning **`No match`** only means the entity was absent from the indexed Tamil Nadu dataset—not that an LLP is unregistered outside Tamil Nadu.
- **Missing Source Names:** Some official source records contain `null` or empty entity names (e.g., `AAY-4691` in the imported Tamil Nadu MCA LLP dataset). Such rows are surfaced truthfully as **`Record found`** alongside **`Name unavailable`**, `"LLP name not available in source dataset"`, and their actual stored registration status.

---

## Submission Deliverables

Track deliverables and walkthrough preparation in [`SUBMISSION_CHECKLIST.md`](SUBMISSION_CHECKLIST.md) and [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md):

1. **Live Application URL:** `[INSERT VERIFIED PUBLIC DEPLOYMENT URL HERE]`
2. **Public GitHub Repository:** https://github.com/Thirumugilathavan/CIIN-CHECKER
3. **Complete AI Chats:** Original conversation export added in [`ai-chats/Explain CIN Checker_.md`](ai-chats/Explain%20CIN%20Checker_.md) (plus technical log in [`AI_CHATS.md`](AI_CHATS.md))
4. **Project Demonstration Video:** `[INSERT PROJECT DEMONSTRATION VIDEO LINK HERE]`
