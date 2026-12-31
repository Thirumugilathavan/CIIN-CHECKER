export const MAX_BULK_IDENTIFIERS = 250;

export const EXAMPLE_IDENTIFIERS = [
  'L17110MH1973PLC019786',
  'L22210MH1995PLC084781',
  'U28120GJ2024PTC154158',
  'AAY-4691',
  'INVALID123',
].join('\n');

/**
 * Split multiline textarea content into non-blank lines while preserving original
 * non-blank token text (only dropping completely empty/whitespace-only lines).
 */
export function parseIdentifierLines(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return [];
  }
  return rawText
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
}

/**
 * Compute per-row duplicate metadata on normalized identifiers while keeping input order.
 */
export function annotateDuplicates(results) {
  const counts = new Map();
  const firstIndex = new Map();

  results.forEach((item, index) => {
    const key = item.normalized_identifier || String(item.original_input || '').trim().toUpperCase();
    counts.set(key, (counts.get(key) || 0) + 1);
    if (!firstIndex.has(key)) {
      firstIndex.set(key, index + 1);
    }
  });

  return results.map((item, index) => {
    const key = item.normalized_identifier || String(item.original_input || '').trim().toUpperCase();
    const totalOccurrences = counts.get(key) || 1;
    return {
      ...item,
      rowNumber: index + 1,
      duplicateCount: totalOccurrences,
      isDuplicate: totalOccurrences > 1,
      firstSeenRow: firstIndex.get(key) || index + 1,
    };
  });
}

export function formatIsoDate(value) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatCurrencyINR(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}
