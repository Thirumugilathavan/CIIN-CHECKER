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
    import_type VARCHAR(30) NOT NULL DEFAULT 'API',
    filename VARCHAR(255) NOT NULL,
    job_mode VARCHAR(30) NOT NULL DEFAULT 'SYNC',
    start_offset INTEGER NOT NULL DEFAULT 0,
    current_offset INTEGER NOT NULL DEFAULT 0,
    target_limit INTEGER,
    batch_size INTEGER NOT NULL DEFAULT 100,
    api_total_records BIGINT,
    api_updated_date VARCHAR(100),
    pages_processed INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    last_successful_batch_at TIMESTAMP WITH TIME ZONE,
    heartbeat_at TIMESTAMP WITH TIME ZONE,
    total_records INTEGER NOT NULL DEFAULT 0,
    inserted_records INTEGER NOT NULL DEFAULT 0,
    updated_records INTEGER NOT NULL DEFAULT 0,
    skipped_records INTEGER NOT NULL DEFAULT 0,
    failed_records INTEGER NOT NULL DEFAULT 0,
    imported_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    status VARCHAR(50) NOT NULL,
    last_error TEXT,
    error_summary JSON,
    rejected_rows JSON,
    failed_offsets JSON,
    pause_requested BOOLEAN NOT NULL DEFAULT FALSE,
    cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS dataset_import_batches (
    id BIGSERIAL PRIMARY KEY,
    import_id BIGINT NOT NULL REFERENCES dataset_imports(id) ON DELETE CASCADE,
    batch_number INTEGER NOT NULL,
    "offset" INTEGER NOT NULL,
    batch_limit INTEGER NOT NULL,
    records_fetched INTEGER NOT NULL DEFAULT 0,
    inserted_records INTEGER NOT NULL DEFAULT 0,
    updated_records INTEGER NOT NULL DEFAULT 0,
    skipped_records INTEGER NOT NULL DEFAULT 0,
    failed_records INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
    error_message TEXT,
    duration_ms INTEGER,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    completed_at TIMESTAMP WITH TIME ZONE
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
    registered_office_address TEXT,
    indian_foreign_company VARCHAR(100),
    nic_code VARCHAR(20),
    industrial_classification TEXT,
    raw_source_data JSON,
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
    district VARCHAR(100),
    roc_code VARCHAR(100),
    registered_office_address TEXT,
    obligation_of_contribution NUMERIC(20, 2),
    number_of_partners INTEGER,
    number_of_designated_partners INTEGER,
    industrial_activity TEXT,
    raw_source_data JSON,
    source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL,
    last_verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);

-- Indexes for lookup and reporting performance
CREATE INDEX IF NOT EXISTS idx_companies_cin ON companies (cin);
CREATE INDEX IF NOT EXISTS idx_companies_company_name ON companies (company_name);
CREATE INDEX IF NOT EXISTS idx_companies_company_status ON companies (company_status);
CREATE INDEX IF NOT EXISTS idx_companies_company_class ON companies (company_class);
CREATE INDEX IF NOT EXISTS idx_companies_company_category ON companies (company_category);
CREATE INDEX IF NOT EXISTS idx_companies_state_code ON companies (state_code);
CREATE INDEX IF NOT EXISTS idx_companies_registered_state ON companies (registered_state);
CREATE INDEX IF NOT EXISTS idx_companies_nic_code ON companies (nic_code);
CREATE INDEX IF NOT EXISTS idx_companies_roc_code ON companies (roc_code);
CREATE INDEX IF NOT EXISTS idx_companies_incorporation_date ON companies (incorporation_date);
CREATE INDEX IF NOT EXISTS idx_companies_source_id ON companies (source_id);

CREATE INDEX IF NOT EXISTS idx_llps_llpin ON llps (llpin);
CREATE INDEX IF NOT EXISTS idx_llps_llp_name ON llps (llp_name);
CREATE INDEX IF NOT EXISTS idx_llps_llp_status ON llps (llp_status);
CREATE INDEX IF NOT EXISTS idx_llps_registered_state ON llps (registered_state);
CREATE INDEX IF NOT EXISTS idx_llps_district ON llps (district);
CREATE INDEX IF NOT EXISTS idx_llps_roc_code ON llps (roc_code);
CREATE INDEX IF NOT EXISTS idx_llps_source_id ON llps (source_id);

CREATE INDEX IF NOT EXISTS idx_dataset_imports_source_id ON dataset_imports (source_id);
CREATE INDEX IF NOT EXISTS idx_dataset_imports_status ON dataset_imports (status);
CREATE INDEX IF NOT EXISTS idx_dataset_imports_imported_at ON dataset_imports (imported_at DESC);
CREATE INDEX IF NOT EXISTS idx_dataset_import_batches_import_id ON dataset_import_batches (import_id);
