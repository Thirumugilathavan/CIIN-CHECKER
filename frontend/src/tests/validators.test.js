import { describe, expect, it } from 'vitest';
import validationRules from '../utils/validation_rules.json';
import {
  COMPANY_TYPE_MAP,
  parseSmartIdentifiers,
  STATE_CODE_MAP,
  summarizeDetectedInput,
  validateAnyIdentifierLocal,
  validateCinLocal,
  validateLlpinLocal,
} from '../utils/validators';

describe('validateCinLocal', () => {
  it('requires non-empty input with explicit message', () => {
    const res = validateCinLocal('   ');
    expect(res.format_valid).toBe(false);
    expect(res.headlineError).toBe('Please enter a CIN to continue.');
  });

  it('normalizes lowercase CIN and decodes valid MCA fields', () => {
    const res = validateCinLocal(' l17110mh1973plc019786 ');
    expect(res.format_valid).toBe(true);
    expect(res.normalized_identifier).toBe('L17110MH1973PLC019786');
    expect(res.decoded).toMatchObject({
      listing_indicator: 'L',
      industry_code: '17110',
      state_code: 'MH',
      state_name: 'Maharashtra',
      incorporation_year: 1973,
      company_type_code: 'PLC',
      registration_number: '019786',
    });
  });

  it('does not reject structurally valid CIN with unmapped 3-letter company category', () => {
    const res = validateCinLocal('U74999DL2020XYZ123456');
    expect(res.format_valid).toBe(true);
    expect(res.decoded.company_type_code).toBe('XYZ');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('provides actionable error guidance for wrong length and lookalike state codes', () => {
    const shortRes = validateCinLocal('L17110MH1973');
    expect(shortRes.format_valid).toBe(false);
    expect(shortRes.headlineError).toBe('Invalid CIN format. Please enter a valid 21-character CIN.');
    expect(shortRes.errors[0].reason).toContain('21 characters');

    const cgRes = validateCinLocal('U74999CG2020PTC123456');
    expect(cgRes.format_valid).toBe(false);
    expect(cgRes.errors[0].reason).toContain("use 'CT'");
  });
});

describe('validateLlpinLocal', () => {
  it('requires non-empty input', () => {
    const res = validateLlpinLocal('');
    expect(res.format_valid).toBe(false);
    expect(res.headlineError).toBe('Please enter an LLPIN to continue.');
  });

  it('accepts hyphenated, compact, and space-separated LLPIN formats', () => {
    expect(validateLlpinLocal('aaa-1234').normalized_identifier).toBe('AAA-1234');
    expect(validateLlpinLocal('aay4691')).toMatchObject({
      format_valid: true,
      normalized_identifier: 'AAY-4691',
      decoded: { prefix: 'AAY', numeric_suffix: '4691' },
    });
    expect(validateLlpinLocal('aaa 1234')).toMatchObject({
      format_valid: true,
      normalized_identifier: 'AAA-1234',
    });
  });

  it('rejects reversed or wrong-length LLPIN values', () => {
    const res = validateLlpinLocal('123-ABCD');
    expect(res.format_valid).toBe(false);
    expect(res.headlineError).toBe('Invalid LLPIN format. Please check the characters and format.');
  });
});

describe('parseSmartIdentifiers', () => {
  it('splits newlines, commas, semicolons, tabs, and whitespace-separated identifiers cleanly', () => {
    const input = 'L17110MH1973PLC019786, l22210mh1995plc084781; AAY-4691\nAAA 1234\tINVALID123';
    expect(parseSmartIdentifiers(input)).toEqual([
      'L17110MH1973PLC019786',
      'l22210mh1995plc084781',
      'AAY-4691',
      'AAA 1234',
      'INVALID123',
    ]);
  });

  it('splits space-separated full CIN candidates while keeping single spaced LLPIN intact', () => {
    expect(parseSmartIdentifiers('L17110MH1973PLC019786 L22210MH1995PLC084781')).toEqual([
      'L17110MH1973PLC019786',
      'L22210MH1995PLC084781',
    ]);
    expect(parseSmartIdentifiers('AAA 1234')).toEqual(['AAA 1234']);
  });
});

describe('validateAnyIdentifierLocal', () => {
  it('classifies CIN, LLPIN, and malformed tokens automatically', () => {
    expect(validateAnyIdentifierLocal('L17110MH1973PLC019786').identifier_type).toBe('CIN');
    expect(validateAnyIdentifierLocal('aay4691').identifier_type).toBe('LLPIN');
    const unknown = validateAnyIdentifierLocal('NOTANID');
    expect(unknown.identifier_type).toBe('UNKNOWN');
    expect(unknown.format_valid).toBe(false);
  });
});

describe('summarizeDetectedInput', () => {
  it('formats live detection labels for single, mixed, and invalid inputs', () => {
    expect(summarizeDetectedInput('')).toMatchObject({ total: 0, summaryLabel: null });
    expect(summarizeDetectedInput('L17110MH1973PLC019786').summaryLabel).toBe('1 CIN detected');
    expect(summarizeDetectedInput('AAY-4691').summaryLabel).toBe('1 LLPIN detected');
    expect(
      summarizeDetectedInput(
        'L17110MH1973PLC019786\nL22210MH1995PLC084781\nU74999DL2020PTC123456\nAAY-4691, AAA-0016'
      ).summaryLabel
    ).toBe('5 identifiers detected: 3 CINs and 2 LLPINs');
    expect(
      summarizeDetectedInput('L17110MH1973PLC019786, AAY-4691, BAD-1').summaryLabel
    ).toBe('3 identifiers detected: 1 CIN, 1 LLPIN, and 1 invalid');
  });

  it('loads shared validation_rules.json and prevents classifying BAD-CIN or arbitrary hyphenated words as LLPIN', () => {
    expect(Object.keys(STATE_CODE_MAP)).toHaveLength(
      Object.keys(validationRules.cin.state_codes).length
    );
    expect(Object.keys(COMPANY_TYPE_MAP)).toHaveLength(
      Object.keys(validationRules.cin.company_types).length
    );

    for (const generic of ['BAD-CIN', 'FOO-BAR', 'HELLO-WORLD', 'NOT-A-CIN']) {
      const res = validateAnyIdentifierLocal(generic);
      expect(res.identifier_type).toBe('UNKNOWN');
      expect(res.format_valid).toBe(false);
    }

    for (const malformedLlp of ['AA-1234', 'AAA-123', '123-ABCD', 'A1A-1234', 'AAA-12A4', 'AAA--1234']) {
      const res = validateAnyIdentifierLocal(malformedLlp);
      expect(res.identifier_type).toBe('LLPIN');
      expect(res.format_valid).toBe(false);
    }

    expect(validateAnyIdentifierLocal('AAY-4691').format_valid).toBe(true);
    expect(validateAnyIdentifierLocal('AAA-0037').format_valid).toBe(true);
    expect(validateAnyIdentifierLocal('ZZZ-9999').format_valid).toBe(true);

    const doubledCin = validateCinLocal('L17110MH1973PLC019786L22210MH1995PLC084781');
    expect(doubledCin.format_valid).toBe(false);
    expect(doubledCin.errors[0].remediation).toMatch(/without a separator/i);
  });
});
