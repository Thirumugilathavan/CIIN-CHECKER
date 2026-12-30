-- PostgreSQL Schema for CIN & LLPIN Checker
-- Database: cin_checker
-- All timestamps use UTC (TIMESTAMP WITH TIME ZONE).

CREATE TABLE IF NOT EXISTS data_sources (
    id BIGSERIAL PRIMARY KEY,
    source_name VARCHAR(255) NOT NULL,
    source_type VARCHAR(100) NOT NULL,
    source_url TEXT,
    description TEXT,
    last_synced_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS dataset_imports (
    id BIGSERIAL PRIMARY KEY,
    dataset_name VARCHAR(255) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    total_records INTEGER NOT NULL DEFAULT 0,
    inserted_records INTEGER NOT NULL DEFAULT 0,
    updated_records INTEGER NOT NULL DEFAULT 0,
    failed_records INTEGER NOT NULL DEFAULT 0,
    imported_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    status VARCHAR(50) NOT NULL,
    source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS companies (
    id BIGSERIAL PRIMARY KEY,
    cin VARCHAR(21) UNIQUE NOT NULL,
    company_name TEXT NOT NULL,
    company_status VARCHAR(100),
    listing_status VARCHAR(100),
    company_class VARCHAR(100),
    company_category VARCHAR(150),
    company_subcategory VARCHAR(150),
    incorporation_date DATE,
    registration_year INTEGER,
    state_code VARCHAR(2),
    registered_state VARCHAR(100),
    roc_code VARCHAR(100),
    authorized_capital NUMERIC(20, 2),
    paid_up_capital NUMERIC(20, 2),
    source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL,
    last_verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS llps (
    id BIGSERIAL PRIMARY KEY,
    llpin VARCHAR(30) UNIQUE NOT NULL,
    llp_name TEXT,
    llp_status VARCHAR(100),
    incorporation_date DATE,
    registered_state VARCHAR(100),
    roc_code VARCHAR(100),
    source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL,
    last_verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);

-- Indexes for lookup and reporting performance
CREATE INDEX IF NOT EXISTS idx_companies_cin ON companies (cin);
CREATE INDEX IF NOT EXISTS idx_companies_company_name ON companies (company_name);
CREATE INDEX IF NOT EXISTS idx_companies_company_status ON companies (company_status);
CREATE INDEX IF NOT EXISTS idx_companies_registered_state ON companies (registered_state);
CREATE INDEX IF NOT EXISTS idx_companies_source_id ON companies (source_id);

CREATE INDEX IF NOT EXISTS idx_llps_llpin ON llps (llpin);
CREATE INDEX IF NOT EXISTS idx_llps_llp_name ON llps (llp_name);
CREATE INDEX IF NOT EXISTS idx_llps_llp_status ON llps (llp_status);
CREATE INDEX IF NOT EXISTS idx_llps_registered_state ON llps (registered_state);
CREATE INDEX IF NOT EXISTS idx_llps_source_id ON llps (source_id);

CREATE INDEX IF NOT EXISTS idx_dataset_imports_source_id ON dataset_imports (source_id);
CREATE INDEX IF NOT EXISTS idx_dataset_imports_imported_at ON dataset_imports (imported_at DESC);
