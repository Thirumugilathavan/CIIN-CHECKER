/**
 * Canonical verification status, entity-name resolution, and registration status helpers.
 * Keeps Verification Status (Record found / Name unavailable / No match / Invalid input / Lookup failed)
 * strictly independent of actual entity Registration Status (e.g. Active, Strike Off).
 */

export function getVerificationMeta(item) {
  if (!item) {
    return {
      code: 'NO_MATCH',
      filterKey: 'not_found',
      badgeLabel: 'No match',
      secondaryLabel: null,
      badgeClass: 'badge--not-found',
      csvStatus: 'No match',
      hasRecord: false,
      isFallback: false,
      entityNameMissing: false,
      entityNameDisplay: 'No matching record was found.',
      registrationStatusDisplay: '—',
      detailNote: 'No matching record was found.',
    };
  }

  const isLlpin = item.identifier_type === 'LLPIN';
  const rec = item.record || null;
  const isFallback = Boolean(item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK');

  if (!item.format_valid) {
    const reason = item.errors?.[0]?.reason || 'Invalid identifier format.';
    return {
      code: 'INVALID_INPUT',
      filterKey: 'invalid',
      badgeLabel: 'Invalid input',
      secondaryLabel: null,
      badgeClass: 'badge--invalid',
      csvStatus: 'Invalid input',
      hasRecord: false,
      isFallback: false,
      entityNameMissing: false,
      entityNameDisplay: null,
      registrationStatusDisplay: '—',
      detailNote: reason,
    };
  }

  if (item.database_status === 'API_ERROR' || item.verification_status === 'LOOKUP_FAILED') {
    const reason =
      item.message || "We couldn't retrieve this information right now. Please try again shortly.";
    return {
      code: 'LOOKUP_FAILED',
      filterKey: 'failed',
      badgeLabel: 'Lookup failed',
      secondaryLabel: null,
      badgeClass: 'badge--invalid',
      csvStatus: 'Lookup failed',
      hasRecord: false,
      isFallback: false,
      entityNameMissing: false,
      entityNameDisplay: null,
      registrationStatusDisplay: '—',
      detailNote: reason,
    };
  }

  if (item.database_status === 'PENDING') {
    return {
      code: 'PENDING',
      filterKey: 'pending',
      badgeLabel: 'Checking...',
      secondaryLabel: null,
      badgeClass: 'badge--neutral',
      csvStatus: 'Checking',
      hasRecord: false,
      isFallback: false,
      entityNameMissing: false,
      entityNameDisplay: null,
      registrationStatusDisplay: '—',
      detailNote: 'Checking record...',
    };
  }

  if (item.database_status === 'FOUND' && rec) {
    const rawName = (rec.company_name || rec.llp_name || '').trim();
    const rawRegStatus = (rec.company_status || rec.llp_status || '').trim();
    const entityNameMissing = !rawName;
    const missingNameMessage = isLlpin
      ? 'LLP name not available in source dataset'
      : 'Company name not available in source dataset';

    return {
      code: entityNameMissing ? 'NAME_UNAVAILABLE' : 'RECORD_FOUND',
      filterKey: 'verified',
      badgeLabel: 'Record found',
      secondaryLabel: entityNameMissing
        ? 'Name unavailable'
        : isFallback
          ? 'Fallback snapshot'
          : null,
      badgeClass: isFallback ? 'badge--warning' : 'badge--valid',
      csvStatus: isFallback ? 'Record found (Fallback)' : 'Record found',
      hasRecord: true,
      isFallback,
      entityNameMissing,
      entityNameDisplay: rawName || missingNameMessage,
      rawEntityName: rawName || null,
      registrationStatusDisplay: rawRegStatus || 'Not reported',
      rawRegistrationStatus: rawRegStatus || null,
      detailNote: entityNameMissing
        ? missingNameMessage
        : item.message || 'Record matched.',
    };
  }

  const noMatchText = isLlpin
    ? 'No matching LLP record was found.'
    : 'No matching company record was found.';

  return {
    code: 'NO_MATCH',
    filterKey: 'not_found',
    badgeLabel: 'No match',
    secondaryLabel: null,
    badgeClass: 'badge--not-found',
    csvStatus: 'No match',
    hasRecord: false,
    isFallback: false,
    entityNameMissing: false,
    entityNameDisplay: null,
    registrationStatusDisplay: '—',
    detailNote: noMatchText,
  };
}
