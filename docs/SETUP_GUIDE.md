# Windows Developer Setup Guide

Complete setup steps for running **CIN & LLPIN Checker** on Windows (PowerShell).

---

## 1. Prerequisites

1. **Python 3.10+** (verified on Python 3.14.7)
2. **Node.js 20+** and **npm**
3. **PostgreSQL 14+** (verified on PostgreSQL 19)

---

## 2. Database Setup

Create the PostgreSQL database `cin_checker` using `psql` or pgAdmin 4:

```sql
CREATE DATABASE cin_checker;
```

> **Note on Special Characters in Passwords:** If your PostgreSQL password contains URI characters such as `@`, `#`, `:`, `/`, `?`, or `%`, percent-encode the password segment in `DATABASE_URL` (e.g., `@` → `%40`).

---

## 3. Backend Setup & Migrations

```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
```

Configure `backend\.env` (never commit `.env`):
- `SECRET_KEY`: long random string
- `DATABASE_URL`: `postgresql+psycopg://postgres:<URL_ENCODED_PASSWORD>@localhost:5432/cin_checker`
- `FRONTEND_URL`: `http://localhost:5173`
- `DATA_GOV_API_KEY`: your `data.gov.in` API key
- `DATA_GOV_API_BASE_URL`: `https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a`
- `COMPANY_BULK_IMPORT_ENABLED`: `false` (default — disables bulk CIN downloads and enforces live API CIN lookup)
- `DATA_GOV_LIVE_LOOKUP_TIMEOUT`: live single-CIN API timeout in seconds (default `15`)
- `DATA_GOV_LIVE_LOOKUP_RETRIES`: retry attempts for live CIN lookups (default `3`)
- `DATA_GOV_MIN_INTERVAL_SECONDS`: throttle interval between upstream API requests (default `0.15`)
- `BULK_VALIDATE_LIVE_CIN_LIMIT`: max unique CINs looked up live concurrently per `/api/v1/validate` request (default `25`)
- `ADMIN_IMPORT_TOKEN`: optional secret token protecting `/api/v1/import/*` (required in production)
- `MAX_UPLOAD_FILE_BYTES`: max upload size per CSV/XLSX dataset file (default `26214400` = 25 MB)
- `MAX_CONTENT_LENGTH`: Flask multipart request cap including headers/mapping JSON (default `27262976` = 26 MB)
- `MAX_UPLOAD_ROWS`: max parsed dataset rows per upload (default `100000`)

Apply migrations and start Flask:

```powershell
$env:FLASK_APP = "run.py"
flask db upgrade
python run.py
```

Verify connectivity:
- `python test_data_gov_api.py` (verifies live `data.gov.in` response)
- `http://localhost:5000/api/v1/health` (verifies Flask + PostgreSQL)

---

## 4. Frontend Setup & Startup

In a second PowerShell window:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173`.

---

## 5. Tests & Production Build

```powershell
# Backend tests (74 tests covering shared validation parity, live/concurrent CIN lookup, disabled bulk import, PostgreSQL LLP integration, and rollback isolation)
cd backend
.\venv\Scripts\pytest -v

# Frontend tests (34 tests across 5 files), ESLint, and production bundle
cd frontend
npm test
npm run lint
npm run build
```

---

## 6. Production Deployment Settings (Vercel Full-Stack / Koyeb / Render)

### Full-Stack Vercel Services Deployment (React/Vite + Python Flask)
- **GitHub Repository / Branch:** `https://github.com/Thirumugilathavan/CIIN-CHECKER` · `feature/data-integration-dashboard`
- **Root Directory:** `.` (repository root; Vercel reads [`vercel.json`](../vercel.json) configuring `services.frontend` at `frontend/` and `services.backend` at `backend/` with `entrypoint: "run.py"`, [`backend/requirements.txt`](../backend/requirements.txt), and [`backend/.python-version`](../backend/.python-version) `3.12`)
- **Plan:** Vercel Hobby (Free)
- **Build & Routing (`vercel.json`):** `frontend` (`npm ci` → `npm run build` → `dist`), `backend` (`framework: "flask"`, `entrypoint: "run.py"`, `maxDuration: 60`); top-level rewrites `/api/(.*)` → `{ "service": "backend" }` and SPA routes → `{ "service": "frontend", "path": "/index.html" }`
- **Database Connection:** Set `DATABASE_URL` to your existing Render `cin-checker-db` External Database URL (`sslmode=require` and `NullPool` applied automatically on `VERCEL=1`). Do **not** run automatic migrations during Vercel cold starts or builds.
- **Required Env Vars:** `FLASK_ENV=production`, `DATABASE_URL`, `SECRET_KEY`, `DATA_GOV_API_KEY`, `DATA_GOV_API_BASE_URL=https://api.data.gov.in/resource/4dbe5667-7b6b-41d7-82af-211562424d9a`, `COMPANY_BULK_IMPORT_ENABLED=false`, `ADMIN_IMPORT_TOKEN`, `BULK_VALIDATE_LIVE_CIN_LIMIT=25`, `DATA_GOV_LIVE_LOOKUP_TIMEOUT=15`, `DATA_GOV_LIVE_LOOKUP_RETRIES=3`, `DATA_GOV_MIN_INTERVAL_SECONDS=0.15`, `LOG_LEVEL=INFO`.

### Alternative WSGI Hosting (Koyeb / Render)
- **Root Directory:** `backend` · **Build:** `pip install -r requirements.txt` · **Start:** `flask db upgrade && gunicorn --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:$PORT run:app` · **Health Check:** `/api/v1/health`.
