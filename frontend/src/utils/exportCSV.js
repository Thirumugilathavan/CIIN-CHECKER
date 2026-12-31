import { getVerificationMeta } from './verificationStatus';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

/**
 * Neutralize potential spreadsheet formula injection while preserving plain negative numbers.
 */
function neutralizeFormulaCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (!str) {
    return '';
  }
  if (FORMULA_TRIGGER_RE.test(str) && !/^-\d+(\.\d+)?$/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a single CSV field following RFC 4180 (quotes doubled, wrapped when needed).
 */
export function escapeCsvCell(value) {
  const safe = neutralizeFormulaCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function getEntityName(item, meta) {
  if (!meta.hasRecord) {
    return '';
  }
  return meta.entityNameDisplay;
}

function getRegistrationStatus(item, meta) {
  if (!meta.hasRecord) {
    return '';
  }
  return meta.rawRegistrationStatus || '';
}

function getStateDisplay(item) {
  if (item.record?.registered_state) {
    return item.record.registered_state;
  }
  if (item.identifier_type === 'CIN' && item.decoded?.state_name) {
    return `${item.decoded.state_name} (${item.decoded.state_code})`;
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not encoded';
  }
  return '';
}

function getYearDisplay(item) {
  if (item.record?.registration_year) {
    return String(item.record.registration_year);
  }
  if (item.identifier_type === 'CIN' && item.decoded?.incorporation_year) {
    return String(item.decoded.incorporation_year);
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not encoded';
  }
  return '';
}

function getCompanyTypeDisplay(item) {
  if (item.record?.company_category) {
    return item.record.company_category;
  }
  if (item.identifier_type === 'CIN' && item.decoded?.company_type_code) {
    return `${item.decoded.company_type_code} — ${item.decoded.company_type_description}`;
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not applicable';
  }
  return '';
}

function getMessageDisplay(item, meta) {
  const parts = [];
  if (meta.entityNameMissing) {
    parts.push(meta.entityNameDisplay);
  }
  if (Array.isArray(item.errors) && item.errors.length > 0) {
    parts.push(...item.errors.map((err) => err.reason));
  } else if (meta.code === 'NO_MATCH') {
    parts.push(meta.detailNote);
  } else if (item.message) {
    parts.push(item.message);
  }
  if (Array.isArray(item.warnings) && item.warnings.length > 0) {
    parts.push(...item.warnings.map((warn) => `Note: ${warn.reason}`));
  }
  return parts.join(' | ');
}

export const CSV_HEADERS = [
  'Original Input',
  'Normalized Identifier',
  'Identifier Type',
  'Format Status',
  'Verification Status',
  'Company or LLP Name',
  'Registration Status',
  'State',
  'Incorporation Year',
  'Company Type',
  'Details / Message',
];

export function buildCsvContent(results) {
  const headerLine = CSV_HEADERS.map(escapeCsvCell).join(',');
  const dataLines = results.map((item) => {
    const meta = getVerificationMeta(item);
    const row = [
      item.original_input ?? '',
      item.normalized_identifier ?? '',
      item.identifier_type ?? 'UNKNOWN',
      item.format_valid ? 'Valid' : 'Invalid',
      meta.csvStatus,
      getEntityName(item, meta),
      getRegistrationStatus(item, meta),
      getStateDisplay(item),
      getYearDisplay(item),
      getCompanyTypeDisplay(item),
      getMessageDisplay(item, meta),
    ];
    return row.map(escapeCsvCell).join(',');
  });

  return [headerLine, ...dataLines].join('\r\n');
}

export function buildExportFilename(date = new Date()) {
  const isoDay = date.toISOString().slice(0, 10);
  return `company-verification-results-${isoDay}.csv`;
}

export function exportResultsToCsv(results) {
  if (!Array.isArray(results) || results.length === 0) {
    return false;
  }

  const csvContent = `\uFEFF${buildCsvContent(results)}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', buildExportFilename());
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
