import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../services/api';

vi.mock('../services/api', () => ({
  API_BASE_URL: 'http://localhost:5000/api/v1',
  verifyCinLive: vi.fn(),
  verifyLlpin: vi.fn(),
  verifyBulkIdentifiers: vi.fn(),
}));

describe('CIN & LLPIN Checker public verification platform', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('renders a clean public dashboard without internal database or admin import controls', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Company verification, made simple.' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Verify company and LLP registration details quickly and easily/i)
    ).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /Company Verification \(CIN\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /LLP Verification \(LLPIN\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Bulk Verify/i })).toBeInTheDocument();

    // Admin/internal jargon must never appear on the public interface
    expect(screen.queryByText(/PostgreSQL/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Datasets/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Import History/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/dataset_imports/i)).not.toBeInTheDocument();
  });

  it('hides removed /datasets admin route behind 404 page', () => {
    window.history.pushState({}, '', '/datasets');
    render(<App />);

    expect(screen.getByRole('heading', { name: /404 — Page Not Found/i })).toBeInTheDocument();
  });

  it('blocks empty CIN and empty LLPIN submissions locally and focuses the field', async () => {
    const user = userEvent.setup();
    render(<App />);

    const cinInput = screen.getByLabelText(/Corporate Identification Number \(CIN\)/i);
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(await screen.findByText('Please enter a CIN to continue.')).toBeInTheDocument();
    expect(cinInput).toHaveAttribute('aria-invalid', 'true');
    expect(cinInput).toHaveFocus();
    expect(api.verifyCinLive).not.toHaveBeenCalled();

    // Switch to LLP mode and verify empty validation
    await user.click(screen.getByRole('tab', { name: /LLP Verification \(LLPIN\)/i }));
    const llpinInput = screen.getByLabelText(/LLP Identification Number \(LLPIN\)/i);
    await user.click(screen.getByRole('button', { name: /Verify LLP/i }));

    expect(await screen.findByText('Please enter an LLPIN to continue.')).toBeInTheDocument();
    expect(llpinInput).toHaveAttribute('aria-invalid', 'true');
    expect(llpinInput).toHaveFocus();
    expect(api.verifyLlpin).not.toHaveBeenCalled();
  });

  it('catches invalid CIN and LLPIN formats client-side before sending API requests', async () => {
    const user = userEvent.setup();
    render(<App />);

    const cinInput = screen.getByLabelText(/Corporate Identification Number \(CIN\)/i);
    await user.type(cinInput, 'INVALIDCIN');
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(
      await screen.findByText('Invalid CIN format. Please enter a valid 21-character CIN.')
    ).toBeInTheDocument();
    expect(api.verifyCinLive).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: /LLP Verification \(LLPIN\)/i }));
    const llpinInput = screen.getByLabelText(/LLP Identification Number \(LLPIN\)/i);
    await user.type(llpinInput, '123-ABCD');
    await user.click(screen.getByRole('button', { name: /Verify LLP/i }));

    expect(
      await screen.findByText('Invalid LLPIN format. Please check the characters and format.')
    ).toBeInTheDocument();
    expect(api.verifyLlpin).not.toHaveBeenCalled();
  });

  it('displays official CIN verification details while omitting missing optional fields', async () => {
    const user = userEvent.setup();
    api.verifyCinLive.mockResolvedValue({
      success: true,
      original_input: 'l17110mh1973plc019786',
      normalized_identifier: 'L17110MH1973PLC019786',
      identifier_type: 'CIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'DATA_GOV_LIVE_API',
      is_live_api: true,
      is_fallback: false,
      api_updated_date: '2023-11-03',
      decoded: {
        listing_indicator: 'L',
        listing_status_label: 'Listed',
        industry_code: '17110',
        state_code: 'MH',
        state_name: 'Maharashtra',
        incorporation_year: 1973,
        company_type_code: 'PLC',
        company_type_description: 'Public Limited Company',
        registration_number: '019786',
      },
      record: {
        cin: 'L17110MH1973PLC019786',
        company_name: 'RELIANCE INDUSTRIES LIMITED',
        company_status: 'Active',
        listing_status: 'Listed',
        company_category: 'Company limited by shares',
        company_class: 'Public',
        roc_code: 'ROC Mumbai',
        registered_state: 'Maharashtra',
        authorized_capital: null,
        paid_up_capital: null,
      },
      errors: [],
      warnings: [],
    });

    render(<App />);
    const cinInput = screen.getByLabelText(/Corporate Identification Number \(CIN\)/i);
    await user.type(cinInput, ' l17110mh1973plc019786 ');
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    await waitFor(() => {
      expect(api.verifyCinLive).toHaveBeenCalledWith(
        'L17110MH1973PLC019786',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    expect(
      await screen.findByRole('heading', { name: 'RELIANCE INDUSTRIES LIMITED' })
    ).toBeInTheDocument();
    expect(screen.getByText('ROC Mumbai')).toBeInTheDocument();
    expect(screen.queryByText('Authorized Capital')).not.toBeInTheDocument();
    expect(screen.queryByText('Not available')).not.toBeInTheDocument();
  });

  it('handles structurally valid unmapped CIN type without rejecting it and shows No Matching Record', async () => {
    const user = userEvent.setup();
    api.verifyCinLive.mockRejectedValue({
      status: 404,
      code: 'NOT_FOUND',
      message: 'No matching record.',
      payload: {
        original_input: 'U74999DL2020XYZ123456',
        normalized_identifier: 'U74999DL2020XYZ123456',
        identifier_type: 'CIN',
        format_valid: true,
        validation_status: 'VALID_FORMAT',
        database_status: 'NOT_FOUND',
        lookup_source: 'DATA_GOV_LIVE_API',
        decoded: {
          listing_indicator: 'U',
          listing_status_label: 'Unlisted',
          industry_code: '74999',
          state_code: 'DL',
          state_name: 'Delhi',
          incorporation_year: 2020,
          company_type_code: 'XYZ',
          company_type_description: 'Unmapped company category code',
          registration_number: '123456',
        },
        warnings: [
          {
            field: 'Company Type',
            reason: "Company type code 'XYZ' is not in our descriptive table.",
          },
        ],
        errors: [],
        record: null,
      },
    });

    render(<App />);
    await user.type(
      screen.getByLabelText(/Corporate Identification Number \(CIN\)/i),
      'U74999DL2020XYZ123456'
    );
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(await screen.findByText(/No matching record found\./i)).toBeInTheDocument();
    expect(screen.getByText(/does not mean the company is unregistered/i)).toBeInTheDocument();
  });

  it('displays clear warning on offline fallback snapshot and friendly message on API failure', async () => {
    const user = userEvent.setup();
    api.verifyCinLive.mockResolvedValueOnce({
      original_input: 'L17110MH1973PLC019786',
      normalized_identifier: 'L17110MH1973PLC019786',
      identifier_type: 'CIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'LOCAL_FALLBACK',
      is_live_api: false,
      is_fallback: true,
      decoded: null,
      record: {
        cin: 'L17110MH1973PLC019786',
        company_name: 'RELIANCE INDUSTRIES LIMITED',
      },
      errors: [],
      warnings: [],
    });

    render(<App />);
    const cinInput = screen.getByLabelText(/Corporate Identification Number \(CIN\)/i);
    await user.type(cinInput, 'L17110MH1973PLC019786');
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(await screen.findByText('Offline Fallback Record')).toBeInTheDocument();
    expect(screen.getByText(/Fallback Snapshot Data:/i)).toBeInTheDocument();

    // Now test API failure state
    api.verifyCinLive.mockRejectedValueOnce({
      status: 503,
      code: 'API_UNAVAILABLE',
      message: "We couldn't retrieve the company information right now. Please try again shortly.",
      payload: null,
    });
    await user.clear(cinInput);
    await user.type(cinInput, 'L22210MH1995PLC084781');
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(
      await screen.findByText(/We couldn't retrieve the company information right now\./i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();
  });

  it('verifies single LLPIN and renders LLP details panel cleanly', async () => {
    const user = userEvent.setup();
    api.verifyLlpin.mockResolvedValue({
      original_input: 'aay4691',
      normalized_identifier: 'AAY-4691',
      identifier_type: 'LLPIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'LOCAL_LLP_DATABASE',
      decoded: { prefix: 'AAY', numeric_suffix: '4691' },
      record: {
        llpin: 'AAY-4691',
        llp_name: 'KONGU TEXTILE LLP',
        llp_status: 'Active',
        roc_code: 'ROC Coimbatore',
        registered_state: 'Tamil Nadu',
        district: 'Coimbatore',
      },
      errors: [],
      warnings: [],
    });

    render(<App />);
    await user.click(screen.getByRole('tab', { name: /LLP Verification \(LLPIN\)/i }));
    await user.type(screen.getByLabelText(/LLP Identification Number \(LLPIN\)/i), 'aay4691');
    await user.click(screen.getByRole('button', { name: /Verify LLP/i }));

    await waitFor(() => {
      expect(api.verifyLlpin).toHaveBeenCalledWith(
        'AAY-4691',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    expect(
      await screen.findByRole('heading', { name: 'KONGU TEXTILE LLP' })
    ).toBeInTheDocument();
    expect(screen.getByText('ROC Coimbatore')).toBeInTheDocument();
    expect(screen.getByText('Coimbatore')).toBeInTheDocument();
  });

  it('automatically switches to Bulk Verify when multiple identifiers are pasted into single input', async () => {
    const user = userEvent.setup();
    api.verifyBulkIdentifiers.mockResolvedValue({
      success: true,
      results: [
        {
          original_input: 'L17110MH1973PLC019786',
          normalized_identifier: 'L17110MH1973PLC019786',
          identifier_type: 'CIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'FOUND',
          record: { company_name: 'RELIANCE INDUSTRIES LIMITED', company_status: 'Active' },
          errors: [],
          warnings: [],
        },
        {
          original_input: 'L22210MH1995PLC084781',
          normalized_identifier: 'L22210MH1995PLC084781',
          identifier_type: 'CIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'FOUND',
          record: { company_name: 'TATA CONSULTANCY SERVICES LIMITED', company_status: 'Active' },
          errors: [],
          warnings: [],
        },
      ],
    });

    render(<App />);
    const cinInput = screen.getByLabelText(/Corporate Identification Number \(CIN\)/i);
    await user.type(cinInput, 'L17110MH1973PLC019786, L22210MH1995PLC084781');
    await user.click(screen.getByRole('button', { name: /Verify Company/i }));

    expect(
      await screen.findByText(/Detected 2 identifiers in your input/i)
    ).toBeInTheDocument();
    expect(await screen.findAllByText('RELIANCE INDUSTRIES LIMITED')).not.toHaveLength(0);
    expect(screen.getAllByText('TATA CONSULTANCY SERVICES LIMITED').length).toBeGreaterThan(0);
  });

  it('handles mixed bulk valid, invalid, not-found, duplicate entries and filters/expands results', async () => {
    const user = userEvent.setup();
    api.verifyBulkIdentifiers.mockResolvedValue({
      success: true,
      results: [
        {
          original_input: 'L17110MH1973PLC019786',
          normalized_identifier: 'L17110MH1973PLC019786',
          identifier_type: 'CIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'FOUND',
          record: {
            cin: 'L17110MH1973PLC019786',
            company_name: 'RELIANCE INDUSTRIES LIMITED',
            company_status: 'Active',
            roc_code: 'ROC Mumbai',
          },
          errors: [],
          warnings: [],
        },
        {
          original_input: 'U74999DL2020PTC999999',
          normalized_identifier: 'U74999DL2020PTC999999',
          identifier_type: 'CIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'NOT_FOUND',
          record: null,
          errors: [],
          warnings: [],
        },
      ],
    });

    render(<App />);
    await user.click(screen.getByRole('tab', { name: /Bulk Verify/i }));
    const textarea = screen.getByLabelText(/Multiple CINs or LLPINs/i);
    await user.type(
      textarea,
      'L17110MH1973PLC019786\nl17110mh1973plc019786\nBAD-CIN\nU74999DL2020PTC999999'
    );
    await user.click(screen.getByRole('button', { name: /Verify Identifiers/i }));

    // Deduplicated valid API call sent only once per unique valid CIN
    await waitFor(() => {
      expect(api.verifyBulkIdentifiers).toHaveBeenCalledWith(
        ['L17110MH1973PLC019786', 'U74999DL2020PTC999999'],
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    const summary = await screen.findByRole('region', { name: /Bulk verification summary/i });
    expect(within(summary).getByText('4')).toBeInTheDocument(); // Total Submitted
    expect(within(summary).getByText('2')).toBeInTheDocument(); // Verified (2 duplicate rows)
    expect(within(summary).getByText(/1 duplicate entry note/i)).toBeInTheDocument();

    // Filter to Invalid only
    await user.click(screen.getByRole('button', { name: 'Invalid' }));
    expect(screen.getByText(/Showing 1 of 4 submitted identifiers/i)).toBeInTheDocument();

    // Reset filter and open View Details on first row
    await user.click(screen.getByRole('button', { name: 'All' }));
    const viewButtons = screen.getAllByRole('button', { name: /View Details/i });
    await user.click(viewButtons[0]);
    expect(await screen.findByText('ROC Mumbai')).toBeInTheDocument();
  });

  it('rejects oversized bulk batch (>250 identifiers) without truncating input or calling API', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('tab', { name: /Bulk Verify/i }));

    const hugeList = Array.from({ length: 252 }, (_, i) => `AAY-${1000 + i}`).join('\n');
    const textarea = screen.getByLabelText(/Multiple CINs or LLPINs/i);
    // Use fireEvent/user paste to avoid slow typing 252 lines
    await user.click(textarea);
    await user.paste(hugeList);
    await user.click(screen.getByRole('button', { name: /Verify Identifiers/i }));

    expect(await screen.findByText(/exceeding the batch limit of 250/i)).toBeInTheDocument();
    expect(api.verifyBulkIdentifiers).not.toHaveBeenCalled();
    expect(textarea.value.split('\n')).toHaveLength(252);
  });
});
