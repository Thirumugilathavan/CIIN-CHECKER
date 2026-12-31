import { describe, expect, it } from 'vitest';
import {
  buildCsvContent,
  buildExportFilename,
  escapeCsvCell,
} from '../utils/exportCSV';

describe('exportCSV utilities', () => {
  it('escapes commas, quotes, newlines, and neutralizes formula prefixes', () => {
    expect(escapeCsvCell('ACME, LLP')).toBe('"ACME, LLP"');
    expect(escapeCsvCell('Quote "Test"')).toBe('"Quote ""Test"""');
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1234')).toBe("'+1234");
    expect(escapeCsvCell('-42.5')).toBe('-42.5');
  });

  it('builds consistent CSV rows for found, name-unavailable (AAY-4691), no-match, and invalid inputs', () => {
    const csv = buildCsvContent([
      {
        original_input: 'L17110MH1973PLC019786',
        normalized_identifier: 'L17110MH1973PLC019786',
        identifier_type: 'CIN',
        format_valid: true,
        database_status: 'FOUND',
        decoded: {
          state_code: 'MH',
          state_name: 'Maharashtra',
          incorporation_year: 1973,
          company_type_code: 'PLC',
          company_type_description: 'Public Limited Company',
        },
        record: {
          company_name: 'RELIANCE INDUSTRIES LIMITED',
          company_status: 'Active',
        },
        errors: [],
        warnings: [],
      },
      {
        original_input: 'AAY-4691',
        normalized_identifier: 'AAY-4691',
        identifier_type: 'LLPIN',
        format_valid: true,
        database_status: 'FOUND',
        record: {
          llp_name: null,
          llp_status: 'Active',
          registered_state: 'Tamil Nadu',
        },
        errors: [],
        warnings: [],
      },
      {
        original_input: 'ZZZ-9999',
        normalized_identifier: 'ZZZ-9999',
        identifier_type: 'LLPIN',
        format_valid: true,
        database_status: 'NOT_FOUND',
        record: null,
        errors: [],
        warnings: [],
      },
      {
        original_input: 'BAD-ID',
        normalized_identifier: 'BAD-ID',
        identifier_type: 'UNKNOWN',
        format_valid: false,
        database_status: 'NOT_CHECKED',
        record: null,
        errors: [{ reason: 'Invalid format.' }],
        warnings: [],
      },
    ]);

    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain('Original Input,Normalized Identifier,Identifier Type,Format Status,Verification Status,Company or LLP Name,Registration Status');
    expect(lines[1]).toContain('Valid,Record found,RELIANCE INDUSTRIES LIMITED,Active');
    expect(lines[2]).toContain('Valid,Record found,LLP name not available in source dataset,Active,Tamil Nadu');
    expect(lines[3]).toContain('Valid,No match,,');
    expect(lines[4]).toContain('Invalid,Invalid input,,');
  });

  it('builds a date-stamped filename', () => {
    const filename = buildExportFilename(new Date('2026-12-30T10:00:00Z'));
    expect(filename).toBe('company-verification-results-2026-12-30.csv');
  });
});
