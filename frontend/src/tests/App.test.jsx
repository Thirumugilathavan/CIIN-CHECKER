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

describe('CIN & LLPIN Checker unified verification platform', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('renders ONE universal verification section without tabs and without internal admin links', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Company verification, made simple.' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Verify your company or LLP' })
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Enter CIN or LLPIN. For multiple identifiers, paste one per line.')
    ).toBeInTheDocument();

    // No 3-tab selector and only Verify + Clear controls
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();

    // No admin/DB jargon in public interface
    expect(screen.queryByText(/PostgreSQL/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Datasets/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Import History/i)).not.toBeInTheDocument();
  });

  it('hides removed /datasets admin route behind 404 page', () => {
    window.history.pushState({}, '', '/datasets');
    render(<App />);

    expect(screen.getByRole('heading', { name: /404 — Page Not Found/i })).toBeInTheDocument();
  });

  it('shows live detected identifier counts for single CIN, single LLPIN, and mixed batches', async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);

    await user.type(input, 'L17110MH1973PLC019786');
    expect(screen.getByText('1 CIN detected')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'AAY-4691');
    expect(screen.getByText('1 LLPIN detected')).toBeInTheDocument();

    await user.clear(input);
    await user.paste(
      'L17110MH1973PLC019786\nL22210MH1995PLC084781\nU74999DL2020PTC123456\nAAY-4691; AAA-0016'
    );
    expect(screen.getByText('5 identifiers detected: 3 CINs and 2 LLPINs')).toBeInTheDocument();
  });

  it('handles empty submission locally without API requests', async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByText('Please enter a CIN or LLPIN to continue.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
    expect(api.verifyCinLive).not.toHaveBeenCalled();
    expect(api.verifyLlpin).not.toHaveBeenCalled();
    expect(api.verifyBulkIdentifiers).not.toHaveBeenCalled();
  });

  it('catches invalid CIN and invalid LLPIN formats client-side before sending API requests', async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);

    // Invalid CIN
    await user.type(input, 'L17110MH1973');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(
      await screen.findByText('Invalid CIN format. Please enter a valid 21-character CIN.')
    ).toBeInTheDocument();
    expect(api.verifyCinLive).not.toHaveBeenCalled();

    // Invalid LLPIN
    await user.clear(input);
    await user.type(input, '123-ABCD');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(
      await screen.findByText('Invalid LLPIN format. Please check the characters and format.')
    ).toBeInTheDocument();
    expect(api.verifyLlpin).not.toHaveBeenCalled();
  });

  it('automatically verifies single valid CIN and hides empty optional fields', async () => {
    const user = userEvent.setup();
    api.verifyCinLive.mockResolvedValue({
      original_input: 'l17110mh1973plc019786',
      normalized_identifier: 'L17110MH1973PLC019786',
      identifier_type: 'CIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      lookup_source: 'DATA_GOV_LIVE_API',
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
        roc_code: 'ROC Mumbai',
        registered_state: 'Maharashtra',
        authorized_capital: null,
      },
      errors: [],
      warnings: [],
    });

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.type(input, 'l17110mh1973plc019786');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => {
      expect(api.verifyCinLive).toHaveBeenCalledWith(
        'L17110MH1973PLC019786',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    expect(
      await screen.findByRole('heading', { name: 'RELIANCE INDUSTRIES LIMITED' })
    ).toBeInTheDocument();
    expect(screen.getByText('Record found')).toBeInTheDocument();
    expect(screen.queryByText('Authorized Capital')).not.toBeInTheDocument();
  });

  it('displays AAY-4691 with missing LLP name explanation instead of No matching record', async () => {
    const user = userEvent.setup();
    api.verifyLlpin.mockResolvedValue({
      original_input: 'aay-4691',
      normalized_identifier: 'AAY-4691',
      identifier_type: 'LLPIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      database_status: 'FOUND',
      verification_status: 'NAME_UNAVAILABLE',
      entity_name_missing: true,
      lookup_source: 'LOCAL_DATABASE',
      decoded: { prefix: 'AAY', numeric_suffix: '4691' },
      record: {
        llpin: 'AAY-4691',
        llp_name: null,
        llp_status: 'Active',
        incorporation_date: '2021-09-06',
        roc_code: 'ROC Coimbatore',
        registered_state: 'Tamil Nadu',
        district: 'Coimbatore',
        industrial_activity: 'Business Services',
      },
      errors: [],
      warnings: [],
    });

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.type(input, 'aay-4691');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => {
      expect(api.verifyLlpin).toHaveBeenCalledWith(
        'AAY-4691',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    expect(
      await screen.findByRole('heading', { name: 'LLP name not available in source dataset' })
    ).toBeInTheDocument();
    expect(screen.getByText('Record found')).toBeInTheDocument();
    expect(screen.getByText('Name unavailable')).toBeInTheDocument();
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText('ROC Coimbatore')).toBeInTheDocument();
    expect(screen.queryByText(/No matching record/i)).not.toBeInTheDocument();

    // Test Clear button resets workspace cleanly
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(input).toHaveValue('');
    expect(screen.queryByText('ROC Coimbatore')).not.toBeInTheDocument();
  });

  it('displays No matching LLP record was found for nonexistent LLPIN without Active or Verified status', async () => {
    const user = userEvent.setup();
    api.verifyLlpin.mockRejectedValue({
      status: 404,
      code: 'NOT_FOUND',
      message: 'No matching record.',
      payload: {
        original_input: 'ZZZ-9999',
        normalized_identifier: 'ZZZ-9999',
        identifier_type: 'LLPIN',
        format_valid: true,
        validation_status: 'VALID_FORMAT',
        database_status: 'NOT_FOUND',
        verification_status: 'NO_MATCH',
        decoded: { prefix: 'ZZZ', numeric_suffix: '9999' },
        record: null,
        errors: [],
        warnings: [],
      },
    });

    render(<App />);
    await user.type(screen.getByLabelText(/CIN or LLPIN identifier input/i), 'ZZZ-9999');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(
      await screen.findByRole('heading', { name: 'No matching LLP record was found.' })
    ).toBeInTheDocument();
    expect(screen.getByText('No match')).toBeInTheDocument();
    expect(screen.queryByText('Verified')).not.toBeInTheDocument();
    expect(screen.queryByText('Record found')).not.toBeInTheDocument();
    expect(screen.queryByText('Active')).not.toBeInTheDocument();
  });

  it('allows structurally valid unmapped CIN category and shows API failure retry cleanly', async () => {
    const user = userEvent.setup();
    api.verifyCinLive.mockRejectedValueOnce({
      status: 503,
      code: 'API_UNAVAILABLE',
      message: "We couldn't retrieve the information right now. Please try again shortly.",
      payload: null,
    });

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.type(input, 'U74999DL2020XYZ123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(api.verifyCinLive).toHaveBeenCalledWith(
      'U74999DL2020XYZ123456',
      expect.any(Object)
    );
    expect(
      await screen.findByText(/We couldn't retrieve the information right now/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();
  });

  it('verifies mixed CINs, LLPINs, AAY-4691, nonexistent, duplicate, and invalid inputs in 6-column table and filters correctly', async () => {
    const user = userEvent.setup();
    api.verifyBulkIdentifiers.mockImplementation(async (chunk) => ({
      success: true,
      results: chunk.map((id) => {
        if (id === 'L17110MH1973PLC019786') {
          return {
            original_input: id,
            normalized_identifier: id,
            identifier_type: 'CIN',
            format_valid: true,
            validation_status: 'VALID_FORMAT',
            database_status: 'FOUND',
            record: {
              cin: id,
              company_name: 'RELIANCE INDUSTRIES LIMITED',
              company_status: 'Active',
              roc_code: 'ROC Mumbai',
            },
            errors: [],
            warnings: [],
          };
        }
        if (id === 'AAY-4691') {
          return {
            original_input: id,
            normalized_identifier: 'AAY-4691',
            identifier_type: 'LLPIN',
            format_valid: true,
            validation_status: 'VALID_FORMAT',
            database_status: 'FOUND',
            record: {
              llpin: 'AAY-4691',
              llp_name: null,
              llp_status: 'Active',
              roc_code: 'ROC Coimbatore',
              district: 'Coimbatore',
            },
            errors: [],
            warnings: [],
          };
        }
        if (id === 'AAA-0037') {
          return {
            original_input: id,
            normalized_identifier: 'AAA-0037',
            identifier_type: 'LLPIN',
            format_valid: true,
            validation_status: 'VALID_FORMAT',
            database_status: 'FOUND',
            record: {
              llpin: 'AAA-0037',
              llp_name: 'ART & LOGISTICS (CHENNAI) LLP',
              llp_status: 'Strike Off',
            },
            errors: [],
            warnings: [],
          };
        }
        return {
          original_input: id,
          normalized_identifier: id,
          identifier_type: 'LLPIN',
          format_valid: true,
          validation_status: 'VALID_FORMAT',
          database_status: 'NOT_FOUND',
          record: null,
          errors: [],
          warnings: [],
        };
      }),
    }));

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.click(input);
    await user.paste(
      'L17110MH1973PLC019786\nl17110mh1973plc019786, AAY-4691; AAA-0037\nZZZ-9999\nBAD-CIN'
    );
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    // Unique valid identifiers deduplicated into LLP & CIN chunks
    await waitFor(() => {
      expect(api.verifyBulkIdentifiers).toHaveBeenCalledTimes(2);
    });

    const summary = await screen.findByRole('region', { name: /Bulk verification summary/i });
    expect(within(summary).getByText('6')).toBeInTheDocument(); // Total Submitted
    expect(within(summary).getByText('4')).toBeInTheDocument(); // Record Found (2 Reliance dupes + AAY-4691 + AAA-0037)
    expect(within(summary).getByText(/1 duplicate entry/i)).toBeInTheDocument();

    // 6-column table headers verified
    const table = screen.getByRole('table');
    ['Input Identifier', 'Identifier Type', 'Entity Name', 'Verification Status', 'Registration Status', 'Action'].forEach(
      (header) => {
        expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
      }
    );

    // Check AAY-4691 displays missing-name text + Record found + Active + View Details
    expect(within(table).getByText('LLP name not available in source dataset')).toBeInTheDocument();
    // Check Strike Off LLP shows Record found + Strike Off independently
    expect(within(table).getByText('ART & LOGISTICS (CHENNAI) LLP')).toBeInTheDocument();
    expect(within(table).getByText('Strike Off')).toBeInTheDocument();
    // Check nonexistent LLP shows No match + no View Details button (only 4 records exist -> 4 View Details buttons in desktop table)
    expect(within(table).getByText('No matching LLP record was found.')).toBeInTheDocument();
    expect(within(table).getAllByRole('button', { name: /View Details/i })).toHaveLength(4);

    // Expand AAY-4691 View Details
    await user.click(within(table).getAllByRole('button', { name: /View Details/i })[2]);
    expect(await screen.findByText('ROC Coimbatore')).toBeInTheDocument();

    // Test status filtering
    await user.click(screen.getByRole('button', { name: 'Verified / Record found' }));
    expect(screen.getByText(/Showing 4 of 6 submitted identifiers/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'No Match' }));
    expect(screen.getByText(/Showing 1 of 6 submitted identifiers/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Invalid' }));
    expect(screen.getByText(/Showing 1 of 6 submitted identifiers/i)).toBeInTheDocument();
  });

  it('rejects oversized input (>250 identifiers) without truncating text or calling API', async () => {
    const user = userEvent.setup();
    render(<App />);

    const hugeList = Array.from({ length: 255 }, (_, i) => `AAY-${1000 + i}`).join('\n');
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.click(input);
    await user.paste(hugeList);
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByText(/Maximum batch limit exceeded \(255 \/ 250\)/i)).toBeInTheDocument();
    expect(api.verifyBulkIdentifiers).not.toHaveBeenCalled();
    expect(input.value.split('\n')).toHaveLength(255);
  });

  it('verifies multiple CINs only, multiple LLPINs only, and offline fallback warning cleanly', async () => {
    const user = userEvent.setup();
    api.verifyBulkIdentifiers.mockImplementation(async (chunk) => ({
      success: true,
      results: chunk.map((id) =>
        id.startsWith('L')
          ? {
              original_input: id,
              normalized_identifier: id,
              identifier_type: 'CIN',
              format_valid: true,
              database_status: 'FOUND',
              lookup_source: 'LOCAL_FALLBACK',
              is_fallback: true,
              record: { company_name: `COMPANY ${id}`, company_status: 'Active' },
              errors: [],
              warnings: [],
            }
          : {
              original_input: id,
              normalized_identifier: id,
              identifier_type: 'LLPIN',
              format_valid: true,
              database_status: 'FOUND',
              lookup_source: 'LOCAL_DATABASE',
              record: { llp_name: `ENTITY ${id}`, llp_status: 'Active' },
              errors: [],
              warnings: [],
            }
      ),
    }));

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);

    // Multiple CINs only (including fallback snapshot indicator)
    await user.click(input);
    await user.paste('L17110MH1973PLC019786\nL22210MH1995PLC084781');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findAllByText('COMPANY L17110MH1973PLC019786')).not.toHaveLength(0);
    expect(screen.getAllByText('Fallback snapshot').length).toBeGreaterThanOrEqual(2);

    // Clear and run Multiple LLPINs only
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await user.click(input);
    await user.paste('AAA-0016\nAAA-0035');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findAllByText('ENTITY AAA-0016')).not.toHaveLength(0);
    expect(screen.getAllByText('ENTITY AAA-0035').length).toBeGreaterThan(0);
  });

  it('shows accessible tooltip for Name unavailable and Tamil Nadu LLP coverage disclosure', async () => {
    const user = userEvent.setup();
    api.verifyBulkIdentifiers.mockResolvedValueOnce({
      success: true,
      results: [
        {
          original_input: 'AAY-4691',
          normalized_identifier: 'AAY-4691',
          identifier_type: 'LLPIN',
          format_valid: true,
          database_status: 'FOUND',
          lookup_source: 'LOCAL_POSTGRES_LLP',
          record: { llpin: 'AAY-4691', llp_name: null, llp_status: 'Active' },
          errors: [],
          warnings: [],
        },
        {
          original_input: 'ZZZ-9999',
          normalized_identifier: 'ZZZ-9999',
          identifier_type: 'LLPIN',
          format_valid: true,
          database_status: 'NOT_FOUND',
          lookup_source: 'LOCAL_POSTGRES_LLP',
          record: null,
          errors: [],
          warnings: [],
        },
      ],
    });

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.click(input);
    await user.paste('AAY-4691\nZZZ-9999');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(
      await screen.findByRole('button', { name: /Why is the entity name unavailable\?/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/25,259 indexed Tamil Nadu MCA LLP records/i)
    ).toBeInTheDocument();
  });

  it('supports Stop cancellation during bulk verification without applying stale responses', async () => {
    const user = userEvent.setup();
    let resolvePending;
    api.verifyBulkIdentifiers.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );

    render(<App />);
    const input = screen.getByLabelText(/CIN or LLPIN identifier input/i);
    await user.click(input);
    await user.paste('AAY-4691\nAAA-0037');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    const stopBtn = await screen.findByRole('button', { name: /Stop/i });
    await user.click(stopBtn);

    // Resolve late promise after user clicked Stop — state must remain stopped/cancelled cleanly
    resolvePending({
      success: true,
      results: [
        {
          original_input: 'AAY-4691',
          normalized_identifier: 'AAY-4691',
          identifier_type: 'LLPIN',
          format_valid: true,
          database_status: 'FOUND',
          record: { llpin: 'AAY-4691', llp_name: 'SHOULD NOT OVERWRITE', llp_status: 'Active' },
          errors: [],
          warnings: [],
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Verify' })).toBeInTheDocument();
    });
    expect(screen.queryByText('SHOULD NOT OVERWRITE')).not.toBeInTheDocument();
  });
});
