# CIN & LLPIN Checker

A full-stack corporate identifier validation, structural decoding, and local PostgreSQL lookup platform for Indian **Corporate Identification Numbers (CIN)** and **Limited Liability Partnership Identification Numbers (LLPIN)**.

Built with a three-layer architecture:

```text
React Frontend (Vite + ES6+ JS) ──▶ Flask REST API (Python) ──▶ PostgreSQL (cin_checker)
```

---

## Key Features

- **21-Character CIN Validation & Decoding:**
  - Validates total length (21 chars), listing indicator (`L`/`U`), 5-digit NIC industry code, recognized MCA state/ROC jurisdiction codes (including preserved legacy codes `OR`, `UR`, `DD`, `TG`), incorporation year (`1850`–present), 3-letter company category code (`PLC`, `PTC`, `OPC`, `GOI`, `SGC`, `FTC`, `NPL`, `GAP`, `GAT`, `ULL`, `ULT`, `FLC`), and 6-digit registration sequence.
  - Treats structurally valid but unmapped 3-letter company category codes as **valid format with warning**, rather than rejecting them outright.
- **Dedicated LLPIN Validator:**
  - Validates MCA domestic LLPINs (`AAA-1234` — 3 alphabetic letters + optional hyphen + 4 numeric digits) independently of CIN logic.
  - Normalizes case, whitespace, and missing/variant separators into canonical `AAA-1234` format.
  - Explicitly distinguishes non-encoded attributes (listing status, state, incorporation year, company type) without inventing CIN-style metadata.
- **Bulk Validation (Up to 500 Identifiers per Request):**
  - Accepts mixed batches of CINs, LLPINs, and unknown inputs one per line, preserves input order, detects duplicates, prevents concurrent duplicate submissions, and batches database lookups cleanly.
- **Local PostgreSQL Lookup & Clear Verification Boundaries:**
  - Separates **Format Validity** (`VALID_FORMAT`, `INVALID_FORMAT`, `UNKNOWN_IDENTIFIER`), **Database Lookup Status** (`FOUND`, `NOT_FOUND`, `NOT_CHECKED`), and **Registration Status** (source-provided only).
  - Never conflates structural validity with proof of official MCA registration or active legal status.
- **Audit-Safe CSV Export:**
  - Exports filtered/displayed results to a date-stamped CSV (`cin-llpin-validation-YYYY-MM-DD.csv`) with RFC 4180 escaping and spreadsheet formula-injection protection.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 (ES6+ JavaScript), Vite 6, React Router DOM, Axios, Lucide React, CSS3 |
| **Backend** | Python 3, Flask 3, Flask-SQLAlchemy, Flask-Migrate (Alembic), Flask-CORS, SQLAlchemy 2, psycopg 3, python-dotenv, Gunicorn |
| **Database** | PostgreSQL (`cin_checker`) |
| **Testing** | Pytest (backend), Vitest + React Testing Library (frontend) |

---

## Folder Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── models/          # SQLAlchemy ORM models (Company, LLP, DataSource, DatasetImport)
│   │   ├── routes/          # Flask blueprints (/health, /validate, /companies, /llps, /stats)
│   │   ├── schemas/         # Structured API response & error builders
│   │   ├── services/        # cin_validator, llpin_validator, identifier_service, lookup_service
│   │   └── utils/           # Centralized state_codes.py & company_types.py mappings
│   ├── migrations/          # Flask-Migrate / Alembic revisions (0001_initial_schema.py)
│   ├── tests/               # Pytest unit and Flask API test suite
│   ├── config.py
│   ├── run.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/      # Navbar, Sidebar, InputPanel, ResultsTable, ResultCard, Statistics, badges
│   │   ├── hooks/           # useValidation custom hook
│   │   ├── pages/           # Home, Checker, About, NotFound
│   │   ├── services/        # Axios API client (api.js)
│   │   ├── styles/          # global.css, dashboard.css, components.css, responsive.css
│   │   ├── tests/           # Vitest + React Testing Library tests
│   │   └── utils/           # exportCSV.js, formatters.js
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
├── database/
│   ├── schema.sql           # Standalone PostgreSQL DDL
│   └── sample_data.sql      # Reference metadata & commented template (no fabricated companies)
├── docs/
│   ├── API_DOCUMENTATION.md
│   ├── DATABASE_DOCUMENTATION.md
│   ├── SETUP_GUIDE.md
│   ├── FUTURE_DATASET_INTEGRATION.md
│   ├── CIN_FORMAT_RESEARCH.md
│   ├── LLPIN_FORMAT_RESEARCH.md
│   └── REFERENCE_SOURCES.md
├── .gitignore
└── README.md
```

---

## Quick Start (Local Development)

See [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md) for detailed Windows setup instructions.

### 1. Prerequisites

- **Python 3.10+** (verified on Python 3.14.7)
- **Node.js 20+** and **npm 10+**
- **PostgreSQL 14+** running locally with a database named `cin_checker`

### 2. PostgreSQL Database Setup

```sql
CREATE DATABASE cin_checker;
```

### 3. Backend Setup & Startup

```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # Configure SECRET_KEY and DATABASE_URL
set FLASK_APP=run.py     # PowerShell: $env:FLASK_APP="run.py"
flask db upgrade
python run.py
```

The Flask API runs at `http://localhost:5000` (production WSGI: `gunicorn -w 4 -b 0.0.0.0:5000 run:app`).

### 4. Frontend Setup & Startup

```bash
cd frontend
npm install
copy .env.example .env   # Configure VITE_API_URL=http://localhost:5000/api/v1
npm run dev
```

The React UI runs at `http://localhost:5173`.

---

## Running Tests & Production Build

### Backend (Pytest)

```bash
cd backend
.\venv\Scripts\pytest -v
```

### Frontend (Vitest, ESLint, Vite Build)

```bash
cd frontend
npm test
npm run lint
npm run build
```

---

## API Endpoints Summary

| Method & Path | Description |
| :--- | :--- |
| `GET /api/v1/health` | Verifies Flask API status and PostgreSQL `SELECT 1` connectivity (returns 503 if DB down) |
| `POST /api/v1/validate` | Bulk validates up to 500 CINs/LLPINs and runs batched PostgreSQL lookups |
| `GET /api/v1/companies/<cin>` | Validates CIN format and looks up matching row in `companies` |
| `GET /api/v1/llps/<llpin>` | Validates LLPIN format and looks up matching row in `llps` |
| `GET /api/v1/stats` | Returns total companies, total LLPs, data sources, and last dataset import metadata |

Full request/response contracts are documented in [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md).

---

## CSV Export

Results displayed in the UI can be downloaded via **Export CSV**. Every row includes original input, normalized identifier, identifier type, format validity, validation status, database status, company/LLP name, registration status, state, incorporation year, company type, and detailed error/warning messages. All values are RFC 4180 escaped and neutralized against spreadsheet formula injection.

---

## Current Limitations & Future Dataset Integration

- **No External MCA API:** This application does not scrape websites or assume live MCA API connectivity.
- **No Fabricated Records:** Local PostgreSQL tables ship empty of company/LLP rows; `NOT_FOUND` returns *"No matching record found in the currently available dataset."*
- **FLLPIN Scope:** Foreign LLPINs (FLLPIN) are documented as out of scope for strict offline pattern validation until authoritative prefix rules are verified.
- **Future Imports:** The database schema (`data_sources`, `dataset_imports`) is pre-built to support future CSV/Excel corporate dataset imports. See [`docs/FUTURE_DATASET_INTEGRATION.md`](docs/FUTURE_DATASET_INTEGRATION.md).
