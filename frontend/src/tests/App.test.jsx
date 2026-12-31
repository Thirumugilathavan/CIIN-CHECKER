import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../services/api';

vi.mock('../services/api', () => ({
  API_BASE_URL: 'http://localhost:5000/api/v1',
  checkBackend: vi.fn(),
  getStatistics: vi.fn(),
  validateIdentifiers: vi.fn(),
  getCompany: vi.fn(),
  getCompanies: vi.fn(),
  downloadCompaniesCsv: vi.fn(),
  getLLP: vi.fn(),
  getLLPs: vi.fn(),
  downloadLLPsCsv: vi.fn(),
  getImportHistory: vi.fn(),
  getDataSources: vi.fn(),
  importCompanyMaster: vi.fn(),
  testCompanyMasterApi: vi.fn(),
  getCompanyImportStatus: vi.fn(),
  startCompanyMasterImport: vi.fn(),
  pauseCompanyMasterImport: vi.fn(),
  resumeCompanyMasterImport: vi.fn(),
  cancelCompanyMasterImport: vi.fn(),
  retryCompanyMasterFailedBatches: vi.fn(),
  getImportBatches: vi.fn(),
  previewDatasetFile: vi.fn(),
  uploadCompanyDataset: vi.fn(),
  uploadLlpDataset: vi.fn(),
  downloadImportRejectedCsv: vi.fn(),
}));

describe('CIN & LLPIN Checker App integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');

    api.checkBackend.mockResolvedValue({
      status: 'success',
      backend: 'running',
      database: 'connected',
      database_name: 'cin_checker',
      api_readiness: {
        data_gov_configured: true,
        admin_token_required: false,
        auth_mode: 'development_loopback_only',
      },
    });
    api.getStatistics.mockResolvedValue({
      success: true,
      total_companies: 10,
      total_llps: 25259,
      total_records: 25269,
      active_companies: 10,
      inactive_or_other_companies: 0,
      active_llps: 22000,
      inactive_or_other_llps: 3259,
      company_status_distribution: [{ status: 'Active', count: 10 }],
      company_categories: [{ category: 'Company limited by shares', count: 10 }],
      state_distribution: [{ state: 'Gujarat', count: 10 }],
      company_roc_distribution: [{ roc: 'ROC Ahmedabad', count: 10 }],
      llp_state_distribution: [{ state: 'Tamil Nadu', count: 25259 }],
      llp_roc_distribution: [
        { roc: 'ROC Chennai', count: 19561 },
        { roc: 'ROC Coimbatore', count: 5698 },
      ],
      llp_status_distribution: [{ status: 'Active', count: 22000 }],
      recent_imports: [
        {
          id: 1,
          dataset_name: 'RoC Company Master Data (data.gov.in)',
          import_type: 'API',
          status: 'COMPLETED',
          inserted_records: 10,
          updated_records: 0,
          skipped_records: 0,
          failed_records: 0,
          rejected_count: 0,
          imported_at: '2026-12-31T04:48:00+00:00',
        },
      ],
      last_import: { status: 'COMPLETED' },
      last_import_date: '2026-12-31T04:48:00+00:00',
      dataset_coverage_note: 'Counts reflect imported PostgreSQL records.',
    });
    api.previewDatasetFile.mockResolvedValue({
      success: true,
      filename: 'llps.csv',
      import_type: 'CSV',
      file_size_bytes: 120,
      total_rows: 1,
      headers: ['LLPin', 'LLP Name', 'Company District'],
      sample_rows: [{ LLPin: 'AAZ-1111', 'LLP Name': 'Sample LLP', 'Company District': 'Chennai' }],
      auto_mapping: { llpin: 'LLPin', llp_name: 'LLP Name', district: 'Company District' },
      target_fields: [
        { key: 'llpin', label: 'LLPIN', required: true },
        { key: 'llp_name', label: 'LLP Name', required: false },
        { key: 'district', label: 'District', required: false },
      ],
    });
    api.uploadLlpDataset.mockResolvedValue({
      success: true,
      import_record: {
        id: 2,
        dataset_name: 'LLP Master Dataset Upload',
        import_type: 'CSV',
        filename: 'llps.csv',
        status: 'COMPLETED',
        total_records: 1,
        inserted_records: 1,
        updated_records: 0,
        skipped_records: 0,
        failed_records: 0,
        rejected_count: 0,
      },
    });
    api.testCompanyMasterApi.mockResolvedValue({
      success: true,
      connected: true,
      api_status: 'ok',
      total_available: 3738721,
      updated_date: '2026-10-13T09:47:32Z',
      returned_count: 1,
      latency_ms: 420,
      recommended_batch_size: 100,
      max_batch_size: 500,
      estimated_full_runtime_hours: 94.4,
    });
    api.getCompanyImportStatus.mockResolvedValue({
      success: true,
      worker_alive: false,
      can_resume: true,
      total_companies_in_db: 110,
      job: {
        id: 25,
        dataset_name: 'RoC Company Master Data (data.gov.in Bulk Sync)',
        job_mode: 'BACKGROUND_API',
        status: 'INTERRUPTED',
        start_offset: 0,
        current_offset: 100,
        target_limit: 200,
        batch_size: 100,
        api_total_records: 3738721,
        api_updated_date: '2026-10-13T09:47:32Z',
        pages_processed: 1,
        progress_percent: 50.0,
        total_records: 100,
        inserted_records: 95,
        updated_records: 5,
        skipped_records: 0,
        failed_records: 0,
        failed_batches_count: 0,
        rejected_count: 0,
        last_error: 'Temporary API timeout; safely resume from offset 100.',
        started_at: '2026-12-31T07:00:00+00:00',
        last_successful_batch_at: '2026-12-31T07:00:15+00:00',
      },
      recent_batches: [
        {
          id: 90,
          batch_number: 1,
          offset: 0,
          batch_limit: 100,
          records_fetched: 100,
          inserted_records: 95,
          updated_records: 5,
          skipped_records: 0,
          failed_records: 0,
          status: 'COMPLETED',
          duration_ms: 14500,
        },
      ],
    });
    api.resumeCompanyMasterImport.mockResolvedValue({
      success: true,
      job: { id: 25, status: 'QUEUED', current_offset: 100 },
    });
    api.cancelCompanyMasterImport.mockResolvedValue({
      success: true,
      job: { id: 25, status: 'CANCELLED', current_offset: 100 },
    });
    api.getCompanies.mockResolvedValue({
      success: true,
      items: [
        {
          id: 1,
          cin: 'U27900GJ2025PTC166696',
          company_name: 'EMSGLOB TECHNOLOGIES PRIVATE LIMITED',
          company_status: 'Active',
          registered_state: 'Gujarat',
          roc_code: 'ROC Ahmedabad',
          incorporation_date: '2025-08-26',
        },
      ],
      pagination: { page: 1, per_page: 15, total: 1, total_pages: 1 },
    });
    api.getLLPs.mockResolvedValue({
      success: true,
      items: [],
      pagination: { page: 1, per_page: 15, total: 0, total_pages: 0 },
    });
    api.getImportHistory.mockResolvedValue({
      success: true,
      items: [
        {
          id: 1,
          dataset_name: 'RoC Company Master Data (data.gov.in)',
          filename: 'https://api.data.gov.in/...',
          import_type: 'API',
          status: 'COMPLETED',
          total_records: 10,
          inserted_records: 10,
          updated_records: 0,
          skipped_records: 0,
          failed_records: 0,
          completed_at: '2026-12-31T04:48:00+00:00',
        },
      ],
      pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 },
    });
    api.getDataSources.mockResolvedValue({
      success: true,
      sources: [
        {
          id: 1,
          source_name: 'data.gov.in — RoC-wise Company Master Data',
          source_type: 'API',
          company_count: 10,
          llp_count: 0,
          last_synced_at: '2026-12-31T04:48:00+00:00',
        },
      ],
    });
    api.validateIdentifiers.mockResolvedValue({
      success: true,
      total: 3,
      results: [
        {
          original_input: 'L17110MH1973PLC019786',
          normalized_identifier: 'L17110MH1973PLC019786',
          identifier_type: 'CIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'NOT_FOUND',
          message: 'No matching record found in the currently available dataset.',
          errors: [],
          warnings: [],
          notes: [],
          decoded: {
            listing_indicator: 'L',
            listing_status_label: 'Listed (encoded in CIN)',
            industry_code: '17110',
            industry_division_code: '17',
            industry_division_title: 'Manufacture of textiles',
            industry_subclass_title: 'Preparation and spinning of textile fibres',
            industry_revision_note: 'Pre-2014 incorporations typically reflect NIC-2004.',
            state_code: 'MH',
            state_name: 'Maharashtra',
            roc_jurisdiction: 'ROC Mumbai / ROC Pune',
            incorporation_year: 1973,
            company_type_code: 'PLC',
            company_type_description: 'Public Limited Company',
            registration_number: '019786',
          },
          record: null,
        },
        {
          original_input: 'AAA-1234',
          normalized_identifier: 'AAA-1234',
          identifier_type: 'LLPIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'NOT_FOUND',
          message: 'No matching record found in the currently available dataset.',
          errors: [],
          warnings: [],
          notes: [],
          decoded: {
            prefix: 'AAA',
            numeric_suffix: '1234',
            canonical_format: 'AAA-1234',
            note: 'LLPIN is a sequential MCA identifier.',
          },
          record: null,
        },
        {
          original_input: 'INVALID123',
          normalized_identifier: 'INVALID123',
          identifier_type: 'UNKNOWN',
          format_valid: false,
          validation_status: 'UNKNOWN_IDENTIFIER',
          database_status: 'NOT_CHECKED',
          message: 'Input INVALID123 does not match CIN or LLPIN.',
          errors: [
            {
              code: 'UNKNOWN_IDENTIFIER_FORMAT',
              field: 'Identifier Format',
              position: null,
              reason: 'Input INVALID123 does not match CIN or LLPIN.',
              remediation: 'Enter a 21-char CIN or AAA-1234 LLPIN.',
            },
          ],
          warnings: [],
          notes: [],
          decoded: null,
          record: null,
        },
      ],
    });
  });

  it('renders live Dashboard statistics, navigates to Checker, Directory, and Datasets', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/API & DB Connected/i)).toBeInTheDocument();
    expect(await screen.findByText('Preserved Company Snapshot')).toBeInTheDocument();
    expect(screen.getByText('Imported LLPs')).toBeInTheDocument();
    expect(screen.getByText('Gujarat')).toBeInTheDocument();
    expect(screen.getByText('ROC Chennai')).toBeInTheDocument();

    // Checker flow
    await user.click(screen.getByRole('link', { name: /Open Bulk Checker/i }));
    const textarea = await screen.findByLabelText(/CIN and LLPIN identifiers/i);
    await user.type(textarea, 'L17110MH1973PLC019786\nAAA-1234\nINVALID123');
    await user.click(screen.getByRole('button', { name: /Validate Identifiers/i }));

    await waitFor(() => {
      expect(api.validateIdentifiers).toHaveBeenCalledWith([
        'L17110MH1973PLC019786',
        'AAA-1234',
        'INVALID123',
      ]);
    });

    const detailButtons = await screen.findAllByRole('button', { name: /Details/i });
    await user.click(detailButtons[0]);
    expect(await screen.findByText(/Decoded CIN Attributes/i)).toBeInTheDocument();

    // Directory flow
    await user.click(screen.getByRole('link', { name: /Directory & Search/i }));
    expect(await screen.findByText('EMSGLOB TECHNOLOGIES PRIVATE LIMITED')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Limited Liability Partnerships/i }));
    expect(
      await screen.findByText(/No LLP records match your filters or none are imported yet/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^District$/i)).toBeInTheDocument();

    // Datasets flow
    await user.click(screen.getByRole('link', { name: /^Datasets$/i }));
    expect(await screen.findByText(/Dataset Import History/i)).toBeInTheDocument();
  }, 15000);

  it('previews uploaded LLP file, maps columns, and shows live stats on Datasets page', async () => {
    const user = userEvent.setup();
    window.history.pushState({}, '', '/datasets');
    const { container } = render(<App />);

    expect(await screen.findByText(/Dataset Import History/i)).toBeInTheDocument();
    expect(await screen.findByText(/25,259/)).toBeInTheDocument();

    const csvFile = new File(['LLPin,LLP Name,Company District\nAAZ-1111,Sample LLP,Chennai\n'], 'llps.csv', {
      type: 'text/csv',
    });
    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput, csvFile);

    await waitFor(() => {
      expect(api.previewDatasetFile).toHaveBeenCalled();
    });
    expect(await screen.findByText(/File Preview & Column Mapping/i)).toBeInTheDocument();
  }, 15000);

  it('displays disabled CIN bulk import notice, live API test, and historical telemetry on Datasets page', async () => {
    const user = userEvent.setup();
    window.history.pushState({}, '', '/datasets');
    render(<App />);

    expect(await screen.findByText(/CIN Bulk Import Disabled/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start Import$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resume/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/Historical Batch Telemetry/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Test API Connection/i }));
    expect(await screen.findByText(/37,38,721 total records searchable on data\.gov\.in/i)).toBeInTheDocument();
  }, 15000);

  it('shows Live API Match, Local Fallback warning, and API Unavailable state on CIN Directory lookup', async () => {
    const user = userEvent.setup();
    api.getCompany.mockResolvedValueOnce({
      success: true,
      original_input: 'L17110MH1973PLC019786',
      normalized_identifier: 'L17110MH1973PLC019786',
      identifier_type: 'CIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'DATA_GOV_LIVE_API',
      is_live_api: true,
      is_fallback: false,
      message: 'Live record retrieved from official data.gov.in RoC Company Master Data API.',
      errors: [],
      warnings: [],
      notes: [],
      decoded: { listing_indicator: 'L', state_code: 'MH', incorporation_year: 1973 },
      record: { cin: 'L17110MH1973PLC019786', company_name: 'RELIANCE INDUSTRIES LIMITED', company_status: 'Active' },
    });

    window.history.pushState({}, '', '/directory');
    render(<App />);

    const input = await screen.findByLabelText(/Enter 21-character CIN/i);
    await user.type(input, 'L17110MH1973PLC019786');
    await user.click(screen.getByRole('button', { name: /Validate & Search Live API/i }));

    expect(await screen.findByText(/RELIANCE INDUSTRIES LIMITED/i)).toBeInTheDocument();
    expect(await screen.findByText(/Live API Match/i)).toBeInTheDocument();

    // Offline API unavailable without local fallback -> surfaces error instead of fake success
    api.getCompany.mockRejectedValueOnce({
      status: 503,
      message: 'Live CIN lookup failed because the data.gov.in API is unavailable.',
      payload: {
        success: false,
        original_input: 'L22210MH1995PLC084781',
        normalized_identifier: 'L22210MH1995PLC084781',
        identifier_type: 'CIN',
        format_valid: true,
        validation_status: 'VALID_FORMAT',
        database_status: 'API_ERROR',
        lookup_source: 'API_ERROR',
        is_live_api: false,
        is_fallback: false,
        api_error: 'Timeout contacting data.gov.in',
        message: 'Live CIN lookup failed because the data.gov.in API is unavailable.',
        errors: [],
        warnings: [],
        notes: [],
        decoded: { listing_indicator: 'L', state_code: 'MH', incorporation_year: 1995 },
        record: null,
      },
    });
    await user.clear(input);
    await user.type(input, 'L22210MH1995PLC084781');
    await user.click(screen.getByRole('button', { name: /Validate & Search Live API/i }));

    expect(await screen.findByText(/^API Unavailable$/i)).toBeInTheDocument();
    expect(await screen.findByText(/data\.gov\.in API Unavailable:/i)).toBeInTheDocument();

    // Offline API unavailable WITH local fallback record -> displays Local Fallback notice
    api.getCompany.mockResolvedValueOnce({
      success: true,
      original_input: 'U28120GJ2024PTC154158',
      normalized_identifier: 'U28120GJ2024PTC154158',
      identifier_type: 'CIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'LOCAL_FALLBACK',
      is_live_api: false,
      is_fallback: true,
      api_error: 'Timeout contacting data.gov.in',
      message: 'data.gov.in API unavailable. Showing previously saved local PostgreSQL record.',
      errors: [],
      warnings: [],
      notes: [],
      decoded: { listing_indicator: 'U', state_code: 'GJ', incorporation_year: 2024 },
      record: { cin: 'U28120GJ2024PTC154158', company_name: 'GRL GLOBAL TECH PRIVATE LIMITED', company_status: 'Active' },
    });
    await user.clear(input);
    await user.type(input, 'U28120GJ2024PTC154158');
    await user.click(screen.getByRole('button', { name: /Validate & Search Live API/i }));

    expect(await screen.findByText(/^Local Fallback$/i)).toBeInTheDocument();
    expect(await screen.findByText(/Local Fallback Notice:/i)).toBeInTheDocument();
  }, 15000);

  it('renders NotFound page for unknown routes', async () => {
    window.history.pushState({}, '', '/non-existent-route');
    render(<App />);

    expect(await screen.findByText(/404 — Page Not Found/i)).toBeInTheDocument();
  });
});
