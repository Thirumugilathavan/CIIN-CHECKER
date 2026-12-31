import { describe, expect, it } from 'vitest';
import { buildCsvContent, buildExportFilename, escapeCsvCell } from '../utils/exportCSV';

describe('exportCSV utilities', () => {
  it('escapes commas, quotes, newlines, and neutralizes formula prefixes', () => {
    expect(escapeCsvCell('Acme, "India" Ltd')).toBe('"Acme, ""India"" Ltd"');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
  });

  it('builds CSV rows cleanly for CIN, LLPIN, and invalid identifiers', () => {
    const csv = buildCsvContent([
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
        decoded: {
          state_code: 'MH',
          state_name: 'Maharashtra',
          incorporation_year: 1973,
          company_type_code: 'PLC',
          company_type_description: 'Public Limited Company (limited by shares)',
        },
        record: null,
      },
      {
        original_input: 'aaa1234',
        normalized_identifier: 'AAA-1234',
        identifier_type: 'LLPIN',
        format_valid: true,
        validation_status: 'VALID_FORMAT',
        database_status: 'FOUND',
        message: 'Matching record found in the local dataset.',
        errors: [],
        warnings: [],
        decoded: { prefix: 'AAA', numeric_suffix: '1234' },
        record: {
          llp_name: 'Sample Advisory, LLP',
          llp_status: 'Active',
          registered_state: 'Karnataka',
        },
      },
      {
        original_input: 'BAD123',
        normalized_identifier: 'BAD123',
        identifier_type: 'UNKNOWN',
        format_valid: false,
        validation_status: 'UNKNOWN_IDENTIFIER',
        database_status: 'NOT_CHECKED',
        message: 'Unknown identifier format',
        errors: [{ reason: 'Input BAD123 does not match CIN or LLPIN.' }],
        warnings: [],
        decoded: null,
        record: null,
      },
    ]);

    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('Original Input,Normalized Identifier,Identifier Type');
    expect(lines[0]).toContain('Format Status,Verification Status,Company or LLP Name');
    expect(lines[1]).toContain('Maharashtra (MH),1973,PLC');
    expect(lines[2]).toContain('"Sample Advisory, LLP",Active,Karnataka,Not encoded,Not applicable');
    expect(lines[3]).toContain('Invalid,Invalid input');
  });

  it('builds a date-stamped filename', () => {
    const filename = buildExportFilename(new Date('2026-12-30T10:00:00Z'));
    expect(filename).toBe('company-verification-results-2026-12-30.csv');
  });
});
