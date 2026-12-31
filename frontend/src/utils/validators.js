/**
 * Client-side Indian CIN & LLPIN validation, normalization, and smart multi-identifier parser.
 * Mirrors MCA format specifications so empty/malformed inputs are caught before any API request,
 * while unknown 3-letter company category codes remain structurally valid with a clear note.
 */

const MIN_INCORPORATION_YEAR = 1850;

export const STATE_CODE_MAP = {
  AN: { name: 'Andaman and Nicobar Islands', roc: 'ROC Chennai / Port Blair' },
  AP: { name: 'Andhra Pradesh', roc: 'ROC Vijayawada / Hyderabad' },
  AR: { name: 'Arunachal Pradesh', roc: 'ROC Guwahati / Shillong' },
  AS: { name: 'Assam', roc: 'ROC Guwahati' },
  BR: { name: 'Bihar', roc: 'ROC Patna' },
  CH: { name: 'Chandigarh', roc: 'ROC Chandigarh' },
  CT: { name: 'Chhattisgarh', roc: 'ROC Bilaspur' },
  DD: { name: 'Daman and Diu (Merged UT)', roc: 'ROC Ahmedabad', legacy: true },
  DL: { name: 'Delhi', roc: 'ROC Delhi' },
  DN: { name: 'Dadra & Nagar Haveli and Daman & Diu', roc: 'ROC Ahmedabad' },
  GA: { name: 'Goa', roc: 'ROC Goa' },
  GJ: { name: 'Gujarat', roc: 'ROC Ahmedabad' },
  HP: { name: 'Himachal Pradesh', roc: 'ROC Himachal Pradesh (Shimla)' },
  HR: { name: 'Haryana', roc: 'ROC Delhi & Haryana' },
  JH: { name: 'Jharkhand', roc: 'ROC Ranchi' },
  JK: { name: 'Jammu and Kashmir', roc: 'ROC Jammu' },
  KA: { name: 'Karnataka', roc: 'ROC Bengaluru' },
  KL: { name: 'Kerala', roc: 'ROC Ernakulam' },
  LA: { name: 'Ladakh', roc: 'ROC Jammu / Ladakh UT' },
  LD: { name: 'Lakshadweep', roc: 'ROC Ernakulam' },
  MH: { name: 'Maharashtra', roc: 'ROC Mumbai / ROC Pune' },
  ML: { name: 'Meghalaya', roc: 'ROC Shillong' },
  MN: { name: 'Manipur', roc: 'ROC Guwahati / Shillong' },
  MP: { name: 'Madhya Pradesh', roc: 'ROC Gwalior' },
  MZ: { name: 'Mizoram', roc: 'ROC Guwahati / Shillong' },
  NL: { name: 'Nagaland', roc: 'ROC Guwahati / Shillong' },
  OD: { name: 'Odisha', roc: 'ROC Cuttack' },
  OR: { name: 'Odisha (Legacy Code)', roc: 'ROC Cuttack', legacy: true },
  PB: { name: 'Punjab', roc: 'ROC Chandigarh' },
  PY: { name: 'Puducherry', roc: 'ROC Puducherry' },
  RJ: { name: 'Rajasthan', roc: 'ROC Jaipur' },
  SK: { name: 'Sikkim', roc: 'ROC Gangtok' },
  TG: { name: 'Telangana (Legacy/Regional Code)', roc: 'ROC Hyderabad', legacy: true },
  TN: { name: 'Tamil Nadu', roc: 'ROC Chennai / ROC Coimbatore' },
  TR: { name: 'Tripura', roc: 'ROC Guwahati / Shillong' },
  TS: { name: 'Telangana', roc: 'ROC Hyderabad' },
  UP: { name: 'Uttar Pradesh', roc: 'ROC Kanpur' },
  UR: { name: 'Uttarakhand (Legacy Code)', roc: 'ROC Dehradun', legacy: true },
  UT: { name: 'Uttarakhand', roc: 'ROC Dehradun' },
  WB: { name: 'West Bengal', roc: 'ROC Kolkata' },
};

const LOOKALIKE_STATE_HINTS = {
  CG: "MCA CINs use 'CT' (not 'CG') for Chhattisgarh.",
  UK: "MCA CINs use 'UT' (or legacy 'UR', not 'UK') for Uttarakhand.",
  BH: "MCA CINs use 'BR' (not 'BH') for Bihar.",
  ME: "MCA CINs typically use 'ML' (not 'ME') for Meghalaya.",
  MI: "MCA CINs typically use 'MZ' (not 'MI') for Mizoram.",
};

export const COMPANY_TYPE_MAP = {
  PTC: 'Private Limited Company',
  PLC: 'Public Limited Company',
  OPC: 'One Person Company (Private)',
  NPL: 'Section 8 / Not-for-Profit Company',
  GOI: 'Government of India Company',
  SGC: 'State Government Company',
  FTC: 'Foreign Company (Subsidiary / Place of Business)',
  GAP: 'General Association Public / Guarantee Public Company',
  GAT: 'General Association Private / Guarantee Private Company',
  ULL: 'Public Unlimited Company',
  ULT: 'Private Unlimited Company',
  FLC: 'Financial Lease / Foreign Company Classification',
};

/**
 * Validate CIN structure locally using MCA 21-character format rules.
 */
export function validateCinLocal(rawInput) {
  const raw = typeof rawInput === 'string' ? rawInput : String(rawInput ?? '');
  const trimmed = raw.trim();
  const normalized = trimmed.toUpperCase();
  const errors = [];
  const warnings = [];
  const notes = [];

  if (!normalized) {
    return {
      original_input: raw,
      normalized_identifier: '',
      identifier_type: 'CIN',
      format_valid: false,
      validation_status: 'INVALID_FORMAT',
      headlineError: 'Please enter a CIN to continue.',
      errors: [{ field: 'CIN', reason: 'Please enter a CIN to continue.', remediation: 'Example: L17110MH1973PLC019786' }],
      warnings: [],
      notes: [],
      decoded: null,
    };
  }

  if (/\s/.test(normalized)) {
    errors.push({
      field: 'Spacing',
      reason: 'CIN must not contain internal spaces.',
      remediation: 'Remove extra spaces inside the 21-character CIN (e.g., L17110MH1973PLC019786).',
    });
  }

  if (normalized.length !== 21) {
    errors.push({
      field: 'Length',
      reason: `CIN must be exactly 21 characters long (entered ${normalized.length}).`,
      remediation: 'Expected format: [L/U][5 digits][2-letter State][4-digit Year][3-letter Type][6 digits] (e.g., L17110MH1973PLC019786).',
    });
    return {
      original_input: raw,
      normalized_identifier: normalized,
      identifier_type: 'CIN',
      format_valid: false,
      validation_status: 'INVALID_FORMAT',
      headlineError: 'Invalid CIN format. Please enter a valid 21-character CIN.',
      errors,
      warnings,
      notes,
      decoded: null,
    };
  }

  if (!/^[A-Z0-9]+$/.test(normalized)) {
    errors.push({
      field: 'Characters',
      reason: 'CIN may contain only letters (A–Z) and digits (0–9).',
      remediation: 'Remove hyphens or special characters (e.g., L17110MH1973PLC019786).',
    });
  }

  const listing = normalized[0];
  const industry = normalized.slice(1, 6);
  const stateCode = normalized.slice(6, 8);
  const yearStr = normalized.slice(8, 12);
  const companyType = normalized.slice(12, 15);
  const regNo = normalized.slice(15, 21);

  if (listing !== 'L' && listing !== 'U') {
    errors.push({
      field: 'Listing Indicator (Pos 1)',
      reason: `Invalid listing character '${listing}' at position 1; expected 'L' (Listed) or 'U' (Unlisted).`,
      remediation: "Start the CIN with 'L' for Listed or 'U' for Unlisted.",
    });
  }

  if (!/^\d{5}$/.test(industry)) {
    errors.push({
      field: 'Industry Code (Pos 2–6)',
      reason: `Industry code '${industry}' at positions 2–6 must be 5 digits.`,
      remediation: 'Verify positions 2–6 contain numbers only.',
    });
  }

  const stateInfo = STATE_CODE_MAP[stateCode];
  if (!/^[A-Z]{2}$/.test(stateCode)) {
    errors.push({
      field: 'State Code (Pos 7–8)',
      reason: `State/ROC code '${stateCode}' at positions 7–8 must be 2 letters.`,
      remediation: 'Use an MCA state code such as MH, DL, KA, TN, or GJ.',
    });
  } else if (!stateInfo) {
    const hint = LOOKALIKE_STATE_HINTS[stateCode];
    errors.push({
      field: 'State Code (Pos 7–8)',
      reason: `State/ROC code '${stateCode}' at positions 7–8 is not recognized.${hint ? ` ${hint}` : ''}`,
      remediation: 'Verify the 2-letter MCA state/ROC code (e.g., MH, DL, KA, TN, TS).',
    });
  }

  const currentYear = new Date().getUTCFullYear();
  let parsedYear = null;
  if (!/^\d{4}$/.test(yearStr)) {
    errors.push({
      field: 'Incorporation Year (Pos 9–12)',
      reason: `Incorporation year '${yearStr}' at positions 9–12 is not numeric.`,
      remediation: `Use a 4-digit year between ${MIN_INCORPORATION_YEAR} and ${currentYear}.`,
    });
  } else {
    parsedYear = Number(yearStr);
    if (parsedYear < MIN_INCORPORATION_YEAR || parsedYear > currentYear) {
      errors.push({
        field: 'Incorporation Year (Pos 9–12)',
        reason: `Incorporation year ${parsedYear} is outside the valid range (${MIN_INCORPORATION_YEAR}–${currentYear}).`,
        remediation: `Check positions 9–12 for a year between ${MIN_INCORPORATION_YEAR} and ${currentYear}.`,
      });
      parsedYear = null;
    }
  }

  let typeDesc = COMPANY_TYPE_MAP[companyType] || null;
  if (!/^[A-Z]{3}$/.test(companyType)) {
    errors.push({
      field: 'Company Type (Pos 13–15)',
      reason: `Company type code '${companyType}' at positions 13–15 must be 3 uppercase letters.`,
      remediation: 'Common codes include PTC, PLC, OPC, NPL, GOI, or SGC.',
    });
  } else if (!typeDesc) {
    typeDesc = 'Unmapped company category code';
    warnings.push({
      field: 'Company Type (Pos 13–15)',
      reason: `Category code '${companyType}' matches the 3-letter CIN structure cleanly, though its descriptive label is outside our standard list.`,
    });
  }

  if (!/^\d{6}$/.test(regNo)) {
    errors.push({
      field: 'Registration Number (Pos 16–21)',
      reason: `Registration number '${regNo}' at positions 16–21 must be 6 digits.`,
      remediation: 'Ensure the final 6 characters are numeric.',
    });
  }

  const formatValid = errors.length === 0;
  return {
    original_input: raw,
    normalized_identifier: normalized,
    identifier_type: 'CIN',
    format_valid: formatValid,
    validation_status: formatValid ? 'VALID_FORMAT' : 'INVALID_FORMAT',
    headlineError: formatValid ? null : 'Invalid CIN format. Please enter a valid 21-character CIN.',
    errors,
    warnings,
    notes,
    decoded: formatValid
      ? {
          listing_indicator: listing,
          listing_status_label: listing === 'L' ? 'Listed (encoded in CIN)' : 'Unlisted (encoded in CIN)',
          industry_code: industry,
          state_code: stateCode,
          state_name: stateInfo?.name || null,
          roc_jurisdiction: stateInfo?.roc || null,
          incorporation_year: parsedYear,
          company_type_code: companyType,
          company_type_description: typeDesc,
          registration_number: regNo,
        }
      : null,
  };
}

/**
 * Validate domestic MCA LLPIN format locally (`AAA-1234`, optional separator normalization).
 */
export function validateLlpinLocal(rawInput) {
  const raw = typeof rawInput === 'string' ? rawInput : String(rawInput ?? '');
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();

  if (!upper) {
    return {
      original_input: raw,
      normalized_identifier: '',
      identifier_type: 'LLPIN',
      format_valid: false,
      validation_status: 'INVALID_FORMAT',
      headlineError: 'Please enter an LLPIN to continue.',
      errors: [{ field: 'LLPIN', reason: 'Please enter an LLPIN to continue.', remediation: 'Example: AAA-1234' }],
      warnings: [],
      notes: [],
      decoded: null,
    };
  }

  const match = upper.match(/^([A-Z]{3})[\s\-–—]?([0-9]{4})$/);
  if (match) {
    const [, prefix, suffix] = match;
    const normalized = `${prefix}-${suffix}`;
    const warnings =
      normalized !== upper
        ? [{ field: 'Separator', reason: `Normalized separator to standard MCA format '${normalized}'.` }]
        : [];
    return {
      original_input: raw,
      normalized_identifier: normalized,
      identifier_type: 'LLPIN',
      format_valid: true,
      validation_status: 'VALID_FORMAT',
      headlineError: null,
      errors: [],
      warnings,
      notes: [],
      decoded: {
        prefix,
        numeric_suffix: suffix,
        canonical_format: normalized,
        note: 'LLPIN is a sequential MCA identifier and does not encode state, incorporation year, or company type.',
      },
    };
  }

  const compact = upper.replace(/[\s\-–—]+/g, '');
  let reason = 'MCA domestic LLPIN must be 3 letters followed by a hyphen and 4 digits (e.g., AAA-1234).';
  if (/[-–—]{2,}/.test(upper) || upper.startsWith('-') || upper.endsWith('-')) {
    reason = 'Unexpected hyphen placement. Use one hyphen between the 3 letters and 4 digits (e.g., AAA-1234).';
  } else if (compact.length !== 7) {
    reason = `LLPIN must contain 3 letters and 4 digits (7 alphanumeric characters, e.g., AAA-1234). Found ${compact.length}.`;
  } else if (!/^[A-Z]{3}/.test(compact)) {
    reason = 'First 3 characters of an LLPIN must be letters (A–Z), e.g., AAA-1234.';
  } else if (!/[0-9]{4}$/.test(compact)) {
    reason = 'Last 4 characters of an LLPIN must be numbers (0–9), e.g., AAA-1234.';
  }

  return {
    original_input: raw,
    normalized_identifier: upper,
    identifier_type: 'LLPIN',
    format_valid: false,
    validation_status: 'INVALID_FORMAT',
    headlineError: 'Invalid LLPIN format. Please check the characters and format.',
    errors: [
      {
        field: 'LLPIN',
        reason,
        remediation: 'Example of valid format: AAA-1234 or AAB-5678.',
      },
    ],
    warnings: [],
    notes: [],
    decoded: null,
  };
}

/**
 * Auto-detect CIN vs LLPIN vs UNKNOWN on an individual candidate token and validate it locally.
 */
export function validateAnyIdentifierLocal(rawInput) {
  const raw = typeof rawInput === 'string' ? rawInput : String(rawInput ?? '');
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) {
    return {
      original_input: raw,
      normalized_identifier: '',
      identifier_type: 'UNKNOWN',
      format_valid: false,
      validation_status: 'UNKNOWN_IDENTIFIER',
      headlineError: 'Identifier is empty.',
      errors: [{ field: 'Identifier', reason: 'Empty identifier.' }],
      warnings: [],
      notes: [],
      decoded: null,
    };
  }

  // LLPIN signature: short token with separator (e.g. AAA-1234) or compact AAA1234 / AA-1234
  if (
    (/^[A-Z0-9]{1,5}[\s\-–—]+[A-Z0-9\-–—]{1,7}$/.test(trimmed) && trimmed.length <= 13) ||
    /^[A-Z]{2,3}[0-9]{3,5}$/.test(trimmed)
  ) {
    return validateLlpinLocal(raw);
  }

  const compact = trimmed.replace(/\s+/g, '');
  if (compact.length === 21 || (compact.length >= 15 && /^[A-Z0-9]+$/.test(compact)) || (/^[A-Z][0-9]{4,}[A-Z0-9]*$/.test(compact) && compact.length >= 11)) {
    return validateCinLocal(raw);
  }

  return {
    original_input: raw,
    normalized_identifier: trimmed,
    identifier_type: 'UNKNOWN',
    format_valid: false,
    validation_status: 'UNKNOWN_IDENTIFIER',
    headlineError: 'Unrecognized identifier format.',
    errors: [
      {
        field: 'Format',
        reason: `Input '${trimmed}' does not match a 21-character CIN (e.g., L17110MH1973PLC019786) or an LLPIN (e.g., AAA-1234).`,
        remediation: 'Check for missing characters or typos.',
      },
    ],
    warnings: [],
    notes: [],
    decoded: null,
  };
}

/**
 * Parse raw single/bulk input into separate candidate identifiers across newlines,
 * commas, semicolons, tabs, and reliable whitespace boundaries without breaking spaced LLPINs.
 */
export function parseSmartIdentifiers(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return [];
  }

  const primaryChunks = rawText
    .split(/[\r\n,;\t]+/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);

  const tokens = [];
  for (const chunk of primaryChunks) {
    if (!/\s/.test(chunk)) {
      tokens.push(chunk);
      continue;
    }

    // Keep single spaced LLPINs (e.g. "AAA 1234") intact
    if (/^[A-Za-z]{3}\s+[0-9]{4}$/.test(chunk)) {
      tokens.push(chunk);
      continue;
    }

    const parts = chunk.split(/\s+/).filter(Boolean);
    const compacted = parts.join('');
    // Preserve accidental internal whitespace inside a single 21-char CIN attempt (e.g. "L17110 MH1973PLC019786")
    // unless multiple full identifier candidates exist in the line.
    const looksLikeMultipleCandidates =
      parts.length >= 2 &&
      (compacted.length > 22 ||
        parts.every((p) => /^[A-Za-z0-9\-–—]{6,22}$/.test(p)) ||
        parts.some((p) => /^[A-Za-z0-9]{21}$/.test(p) || /^[A-Za-z]{3}-?[0-9]{4}$/.test(p)));

    if (looksLikeMultipleCandidates) {
      tokens.push(...parts);
    } else {
      tokens.push(chunk);
    }
  }

  return tokens;
}

/**
 * Inspect live textarea contents and build a clear human-readable count & type summary
 * (e.g., "1 CIN detected", "1 LLPIN detected", "5 identifiers detected: 3 CINs and 2 LLPINs").
 */
export function summarizeDetectedInput(rawText) {
  const tokens = parseSmartIdentifiers(rawText);
  const total = tokens.length;

  if (total === 0) {
    return {
      tokens,
      total: 0,
      cinCount: 0,
      llpinCount: 0,
      invalidCount: 0,
      summaryLabel: null,
    };
  }

  let cinCount = 0;
  let llpinCount = 0;
  let invalidCount = 0;

  for (const token of tokens) {
    const check = validateAnyIdentifierLocal(token);
    if (check.format_valid && check.identifier_type === 'CIN') {
      cinCount += 1;
    } else if (check.format_valid && check.identifier_type === 'LLPIN') {
      llpinCount += 1;
    } else {
      invalidCount += 1;
    }
  }

  if (total === 1) {
    if (cinCount === 1) {
      return { tokens, total, cinCount, llpinCount, invalidCount, summaryLabel: '1 CIN detected' };
    }
    if (llpinCount === 1) {
      return { tokens, total, cinCount, llpinCount, invalidCount, summaryLabel: '1 LLPIN detected' };
    }
    const singleCheck = validateAnyIdentifierLocal(tokens[0]);
    const label =
      singleCheck.identifier_type === 'CIN'
        ? '1 CIN detected (check format)'
        : singleCheck.identifier_type === 'LLPIN'
          ? '1 LLPIN detected (check format)'
          : '1 identifier detected (check format)';
    return { tokens, total, cinCount, llpinCount, invalidCount, summaryLabel: label };
  }

  const parts = [];
  if (cinCount > 0) parts.push(`${cinCount} ${cinCount === 1 ? 'CIN' : 'CINs'}`);
  if (llpinCount > 0) parts.push(`${llpinCount} ${llpinCount === 1 ? 'LLPIN' : 'LLPINs'}`);
  if (invalidCount > 0) parts.push(`${invalidCount} invalid`);

  const joined =
    parts.length === 2
      ? `${parts[0]} and ${parts[1]}`
      : parts.length > 2
        ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
        : parts[0] || '';

  return {
    tokens,
    total,
    cinCount,
    llpinCount,
    invalidCount,
    summaryLabel: `${total} identifiers detected: ${joined}`,
  };
}
