# PostgreSQL Database Documentation

**Database Name:** `cin_checker`  
**ORM / Migration Tooling:** SQLAlchemy 2 + Flask-SQLAlchemy + Flask-Migrate (Alembic) + `psycopg` 3

---

## 1. Tables & Schema

All timestamps use UTC (`TIMESTAMP WITH TIME ZONE`). The authoritative SQL DDL lives in [`database/schema.sql`](../database/schema.sql) and is mirrored by Flask-Migrate revision [`backend/migrations/versions/0001_initial_schema.py`](../backend/migrations/versions/0001_initial_schema.py).

### 1.1 `data_sources`

Tracks origins of imported corporate/LLP datasets.

| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `source_name` | `VARCHAR(255)` | `NOT NULL` |
| `source_type` | `VARCHAR(100)` | `NOT NULL` |
| `source_url` | `TEXT` | Nullable |
| `description` | `TEXT` | Nullable |
| `last_synced_at` | `TIMESTAMP WITH TIME ZONE` | Nullable |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC |

### 1.2 `dataset_imports`

Audit trail for every batch CSV/Excel dataset import job.

| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `dataset_name` | `VARCHAR(255)` | `NOT NULL` |
| `filename` | `VARCHAR(255)` | `NOT NULL` |
| `total_records` | `INTEGER` | `NOT NULL`, default `0` |
| `inserted_records` | `INTEGER` | `NOT NULL`, default `0` |
| `updated_records` | `INTEGER` | `NOT NULL`, default `0` |
| `failed_records` | `INTEGER` | `NOT NULL`, default `0` |
| `imported_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC, indexed |
| `status` | `VARCHAR(50)` | `NOT NULL` |
| `source_id` | `BIGINT` | `REFERENCES data_sources(id) ON DELETE SET NULL`, indexed |

### 1.3 `companies`

Stores verified company records keyed by 21-character CIN.

| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `cin` | `VARCHAR(21)` | `UNIQUE NOT NULL`, indexed |
| `company_name` | `TEXT` | `NOT NULL`, indexed |
| `company_status` | `VARCHAR(100)` | Nullable, indexed |
| `listing_status` | `VARCHAR(100)` | Nullable |
| `company_class` | `VARCHAR(100)` | Nullable |
| `company_category` | `VARCHAR(150)` | Nullable |
| `company_subcategory` | `VARCHAR(150)` | Nullable |
| `incorporation_date` | `DATE` | Nullable |
| `registration_year` | `INTEGER` | Nullable |
| `state_code` | `VARCHAR(2)` | Nullable |
| `registered_state` | `VARCHAR(100)` | Nullable, indexed |
| `roc_code` | `VARCHAR(100)` | Nullable |
| `authorized_capital` | `NUMERIC(20, 2)` | Nullable |
| `paid_up_capital` | `NUMERIC(20, 2)` | Nullable |
| `source_id` | `BIGINT` | `REFERENCES data_sources(id) ON DELETE SET NULL`, indexed |
| `last_verified_at` | `TIMESTAMP WITH TIME ZONE` | Nullable |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC |

### 1.4 `llps`

Stores verified LLP records keyed by LLPIN. Per design constraints, no unverified strict length restriction is imposed beyond `VARCHAR(30)` so both `AAA-1234`, unhyphenated values, and future/foreign variants can be stored cleanly.

| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` |
| `llpin` | `VARCHAR(30)` | `UNIQUE NOT NULL`, indexed |
| `llp_name` | `TEXT` | Nullable, indexed |
| `llp_status` | `VARCHAR(100)` | Nullable, indexed |
| `incorporation_date` | `DATE` | Nullable |
| `registered_state` | `VARCHAR(100)` | Nullable, indexed |
| `roc_code` | `VARCHAR(100)` | Nullable |
| `source_id` | `BIGINT` | `REFERENCES data_sources(id) ON DELETE SET NULL`, indexed |
| `last_verified_at` | `TIMESTAMP WITH TIME ZONE` | Nullable |
| `created_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC |
| `updated_at` | `TIMESTAMP WITH TIME ZONE` | `NOT NULL`, UTC |

---

## 2. Database Initialization & Migrations

### Option A: Using Flask-Migrate (Recommended)

```bash
cd backend
.\venv\Scripts\activate
$env:FLASK_APP = "run.py"
flask db upgrade
```

### Option B: Direct SQL Schema Execution

```bash
psql -U postgres -d cin_checker -f database/schema.sql
```

*(Optionally run `database/sample_data.sql` to create the default placeholder `data_sources` metadata entry; no fake company or LLP rows are created.)*
