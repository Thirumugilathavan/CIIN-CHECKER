# CIN & LLPIN Checker

A full-stack corporate identifier validation, structural decoding, PostgreSQL master-data lookup, and dataset-import platform for Indian **Corporate Identification Numbers (CIN)** and **Limited Liability Partnership Identification Numbers (LLPIN)**.

Built with a clean three-layer architecture:

```text
React Frontend (Vite + ES6+ JS) ──▶ Flask REST API (Python) ──▶ PostgreSQL 19 (cin_checker)
```

---

## Key Features

- **21-Character CIN Validation & Decoding:**
  - Validates exact length, `L`/`U` listing indicator, 5-digit NIC industry code, 40 recognized MCA state/ROC jurisdiction codes (including preserved legacy codes `OR`, `UR`, `DD`, `TG`), incorporation year (`1850`–present), 3-letter company category (`PLC`, `PTC`, `OPC`, `GOI`, `SGC`, `FTC`, `NPL`, `GAP`, `GAT`, `ULL`, `ULT`, `FLC`), and 6-digit registration sequence.
  - Treats structurally valid but unmapped 3-letter company category codes as **valid format with warning**, rather than rejecting them.
- **Dedicated LLPIN Validator:**
  - Validates MCA domestic LLPINs (`AAA-1234` — 3 alphabetic letters + optional hyphen + 4 numeric digits) independently of CIN rules.
  - Normalizes case, whitespace, and missing/variant separators into canonical `AAA-1234`.
  - Clearly distinguishes non-encoded attributes (listing status, state, incorporation year, company type).
- **Official `data.gov.in` Live CIN Lookup Architecture (Bulk Sync Disabled):**
  - Instead of bulk downloading millions of CIN rows into PostgreSQL, every CIN search validates the format locally first and queries `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a` live via exact `filters[CIN]` lookup (`User-Agent: CIN-LLPIN-Checker/1.0`) without auto-saving responses to PostgreSQL.
  - Existing preserved local company snapshot records (`100` rows) are kept read-only for emergency offline fallback if the external API is unreachable, while automatic/scheduled bulk CIN downloads are disabled (`COMPANY_BULK_IMPORT_ENABLED=false`).
- **LLP Master Data File-Import Workflow:**
  - Investigation of `https://mcacdm.nic.in/company-master-details` confirmed that MCA CDM LLP Master Details exports are CAPTCHA-gated with no unauthenticated public REST API. The platform provides a multipart `.csv` / `.xlsx` upload & non-destructive upsert pipeline (`POST /api/v1/import/llps/upload` + `POST /api/v1/import/preview`) supporting files up to 25 MB / 100,000 rows (configurable via env), automatic & manual column mapping, duplicate detection, downloadable rejected-record reports (`GET /api/v1/imports/<id>/errors/export`), and full 9-column MCA mapping (including `district` and nullable `llp_name`).
- **Public Verification Platform (Single Universal Verification Workspace):**
  - **Universal Verify Workspace (`/`)**: Combines company (CIN), LLP (LLPIN), and batch checks into one clean input (`"Verify your company or LLP"`). Automatically detects single CINs, single LLPINs, or mixed multi-identifier lists separated by newlines, commas, or semicolons (up to `250` identifiers), performs instant client-side format validation before API calls, deduplicates lookups while preserving all submitted rows, clearly distinguishes **Verification Status** (`Record found`, `Name unavailable`, `No match`, `Invalid input`, `Lookup failed`) from actual **Registration Status** (e.g., handling records with missing source names such as `AAY-4691` cleanly as `"LLP name not available in source dataset"`), and exports formula-safe CSVs.
  - **Format Guide (`/guide`)**: Clear reference for 21-character CIN positions, `AAA-1234` LLPIN format, and verification scope disclaimers.
  - **Backend Administrative Infrastructure Preserved**: Dataset import pipelines, PostgreSQL models/migrations, statistics endpoints, and rejected-record exports remain intact in Flask (`backend/app/routes/`) without exposing internal controls on the public frontend.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 (ES6+ JavaScript), Vite 6, React Router DOM, Axios, Lucide React, CSS3 |
| **Backend** | Python 3, Flask 3, Flask-SQLAlchemy, Flask-Migrate (Alembic), Flask-CORS, SQLAlchemy 2, psycopg 3, python-dotenv, requests, openpyxl, Gunicorn |
| **Database** | PostgreSQL (`cin_checker`) |
| **Testing** | Pytest (backend + PostgreSQL integration), Vitest + React Testing Library (frontend) |

---

## Quick Start (Windows / Local Development)

See [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md) for complete step-by-step instructions.

```powershell
# 1. Backend
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env   # Configure SECRET_KEY, DATABASE_URL, DATA_GOV_API_KEY, ADMIN_IMPORT_TOKEN
$env:FLASK_APP = "run.py"
flask db upgrade
python run.py

# 2. Frontend (second terminal)
cd frontend
npm install
Copy-Item .env.example .env   # VITE_API_URL=http://localhost:5000/api/v1
npm run dev
```

---

## Running Tests & Production Build

```powershell
# Backend tests (unit, mocked API routes, live PostgreSQL reads, rollback-isolated write tests)
cd backend
.\venv\Scripts\pytest -v

# Frontend tests, ESLint, and Vite production build
cd frontend
npm test
npm run lint
npm run build
```

---

## Deployment Notes

- **Backend (Gunicorn WSGI):** `gunicorn -w 4 -b 0.0.0.0:5000 run:app` with `FLASK_ENV=production`, strong `SECRET_KEY`, strict `FRONTEND_URL`, and a strong `ADMIN_IMPORT_TOKEN` (production rejects unauthenticated import requests).
- **Frontend:** Build static assets via `npm run build` (`frontend/dist/`) and configure SPA fallback to `index.html`.
- **Database:** Keep `DATABASE_URL` password percent-encoded (`urllib.parse.quote(..., safe="")`) if it contains special characters such as `@`.

---

## Dataset Coverage & Limitations

- **Dataset Coverage & Limitations:**
  - **Hybrid Data Model (`CIN` = Live API, `LLPIN` = Local PostgreSQL):** Corporate (`CIN`) lookups call the `data.gov.in` RoC API live on demand without local persistence (local company records are read-only fallback only); `LLPIN` lookups query the `25,259` imported Tamil Nadu LLP records in PostgreSQL.
  - **Company Dataset Freshness:** The `data.gov.in` RoC Company Master Data portal notes baseline coverage through **3 November 2023** alongside updated API snapshot metadata (`updated_date` returned per response). It is **not** a guaranteed live MCA register, and a missing match does not prove a company does not exist.
  - **LLP Master Data:** Official MCA CDM LLP downloads require manual CAPTCHA verification; administrative CSV/XLSX uploads are supported on the backend via `/api/v1/import/llps/upload`.
  - **Verification Boundary:** Structural validation confirms syntax only; API/database misses clearly distinguish unavailability from non-existence.
