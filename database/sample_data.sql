-- Sample / Reference Dataset Template for CIN & LLPIN Checker
-- IMPORTANT:
-- Per project rules, no fabricated company or LLP records are stored or seeded.
-- Use this template when importing verified datasets obtained from authorized MCA / open-government sources.

-- Optional metadata record for tracking manually imported open-government datasets:
INSERT INTO data_sources (source_name, source_type, source_url, description)
SELECT
    'Manual Authorized Dataset Import',
    'MANUAL_CSV_OR_EXCEL',
    'https://www.mca.gov.in/',
    'Placeholder source metadata for user-supplied official MCA or data.gov.in corporate datasets.'
WHERE NOT EXISTS (
    SELECT 1 FROM data_sources WHERE source_name = 'Manual Authorized Dataset Import'
);

-- ============================================================================
-- TEMPLATE EXAMPLES ONLY (COMMENTED OUT — DO NOT INSERT UNVERIFIED RECORDS)
-- ============================================================================
--
-- Example Company Insert Template:
-- INSERT INTO companies (
--     cin,
--     company_name,
--     company_status,
--     listing_status,
--     company_class,
--     company_category,
--     company_subcategory,
--     incorporation_date,
--     registration_year,
--     state_code,
--     registered_state,
--     roc_code,
--     authorized_capital,
--     paid_up_capital,
--     source_id,
--     last_verified_at
-- ) VALUES (
--     'L17110MH1973PLC019786',
--     '<VERIFIED_COMPANY_NAME>',
--     '<SOURCE_PROVIDED_STATUS>',
--     '<SOURCE_PROVIDED_LISTING_STATUS>',
--     '<SOURCE_PROVIDED_CLASS>',
--     '<SOURCE_PROVIDED_CATEGORY>',
--     '<SOURCE_PROVIDED_SUBCATEGORY>',
--     '1973-05-08',
--     1973,
--     'MH',
--     'Maharashtra',
--     'RoC-Mumbai',
--     NULL,
--     NULL,
--     (SELECT id FROM data_sources WHERE source_name = 'Manual Authorized Dataset Import' LIMIT 1),
--     CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
-- )
-- ON CONFLICT (cin) DO UPDATE SET
--     company_name = EXCLUDED.company_name,
--     company_status = EXCLUDED.company_status,
--     last_verified_at = EXCLUDED.last_verified_at,
--     updated_at = CURRENT_TIMESTAMP AT TIME ZONE 'UTC';
--
-- Example LLP Insert Template:
-- INSERT INTO llps (
--     llpin,
--     llp_name,
--     llp_status,
--     incorporation_date,
--     registered_state,
--     roc_code,
--     source_id,
--     last_verified_at
-- ) VALUES (
--     '<VERIFIED_LLPIN>',
--     '<VERIFIED_LLP_NAME>',
--     '<SOURCE_PROVIDED_STATUS>',
--     NULL,
--     '<SOURCE_PROVIDED_STATE>',
--     '<SOURCE_PROVIDED_ROC>',
--     (SELECT id FROM data_sources WHERE source_name = 'Manual Authorized Dataset Import' LIMIT 1),
--     CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
-- )
-- ON CONFLICT (llpin) DO UPDATE SET
--     llp_name = EXCLUDED.llp_name,
--     llp_status = EXCLUDED.llp_status,
--     last_verified_at = EXCLUDED.last_verified_at,
--     updated_at = CURRENT_TIMESTAMP AT TIME ZONE 'UTC';
