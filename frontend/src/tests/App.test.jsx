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
  getLLP: vi.fn(),
}));

describe('CIN & LLPIN Checker App integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');

    api.checkBackend.mockResolvedValue({
      status: 'success',
      backend: 'running',
      database: 'connected',
    });
    api.getStatistics.mockResolvedValue({
      success: true,
      total_companies: 0,
      total_llps: 0,
      total_records: 0,
      last_import_date: null,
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
            industry_division_title: 'Manufacture of textiles (NIC-2004) / Paper and paper products (NIC-2008)',
            industry_subclass_title: 'Preparation and spinning of textile fibres (NIC-2004)',
            industry_revision_note: 'Pre-2014 incorporations typically reflect NIC-2004.',
            state_code: 'MH',
            state_name: 'Maharashtra',
            roc_jurisdiction: 'ROC Mumbai / ROC Pune',
            incorporation_year: 1973,
            company_type_code: 'PLC',
            company_type_description: 'Public Limited Company (limited by shares)',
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

  it('navigates from Home to Checker, runs bulk validation, and expands CIN/LLPIN details', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/API & DB Connected/i)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Open Bulk Checker/i }));

    const textarea = await screen.findByLabelText(/CIN and LLPIN identifiers/i);
    await user.type(textarea, 'L17110MH1973PLC019786\nAAA-1234\nINVALID123');
    expect(screen.getByText('3 / 500 identifiers')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Validate Identifiers/i }));

    await waitFor(() => {
      expect(api.validateIdentifiers).toHaveBeenCalledWith([
        'L17110MH1973PLC019786',
        'AAA-1234',
        'INVALID123',
      ]);
    });

    expect(await screen.findByText('Total Submitted')).toBeInTheDocument();
    expect(screen.getByText('Valid Formats')).toBeInTheDocument();

    const detailButtons = screen.getAllByRole('button', { name: /Details/i });
    await user.click(detailButtons[0]);
    expect(await screen.findByText(/Decoded CIN Attributes/i)).toBeInTheDocument();

    await user.click(detailButtons[1]);
    expect(await screen.findByText(/LLPIN Structure Breakdown/i)).toBeInTheDocument();
  });

  it('renders NotFound page for unknown routes', async () => {
    window.history.pushState({}, '', '/non-existent-route');
    render(<App />);

    expect(await screen.findByText(/404 — Page Not Found/i)).toBeInTheDocument();
  });
});
