import { useState } from 'react';
import { AlertTriangle, Check, Copy, Info } from 'lucide-react';
import { formatCurrencyINR, formatIsoDate } from '../utils/formatters';

export default function ResultCard({ item }) {
  const [copied, setCopied] = useState(false);

  const handleCopyDetails = async () => {
    const lines = [
      `Original Input: ${item.original_input}`,
      `Normalized: ${item.normalized_identifier || 'N/A'}`,
      `Type: ${item.identifier_type}`,
      `Validation Status: ${item.validation_status}`,
      `Database Status: ${item.database_status}`,
      `Message: ${item.message}`,
    ];
    if (item.record?.company_name) {
      lines.push(`Company Name: ${item.record.company_name}`);
    }
    if (item.record?.llp_name) {
      lines.push(`LLP Name: ${item.record.llp_name}`);
    }
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write unavailable in non-secure context
    }
  };

  const isCin = item.identifier_type === 'CIN';
  const isLlpin = item.identifier_type === 'LLPIN';

  return (
    <div className="detail-panel">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          marginBottom: '0.85rem',
        }}
      >
        <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          <strong>Row #{item.rowNumber}</strong>
          {item.isDuplicate && (
            <span className="badge badge--warning" style={{ marginLeft: '0.5rem' }}>
              Duplicate ({item.duplicateCount}× · first at row #{item.firstSeenRow})
            </span>
          )}
        </div>

        <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyDetails}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy Details'}
        </button>
      </div>

      {/* Core Metadata */}
      <div className="detail-grid">
        <div className="detail-field">
          <div className="detail-field-label">Original Input</div>
          <div className="detail-field-value mono">{item.original_input}</div>
        </div>
        <div className="detail-field">
          <div className="detail-field-label">Normalized Identifier</div>
          <div className="detail-field-value mono">{item.normalized_identifier || '—'}</div>
        </div>
        <div className="detail-field">
          <div className="detail-field-label">
            {isCin ? 'Live API / Lookup Result' : 'Database Lookup Result'}
          </div>
          <div className="detail-field-value">{item.message}</div>
        </div>
      </div>

      {item.database_status === 'API_ERROR' && !item.record && (
        <div className="alert-box alert-box--error" style={{ marginBottom: '0.85rem' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
          <div style={{ fontSize: '0.85rem' }}>
            <strong>data.gov.in API Unavailable:</strong>{' '}
            {item.api_error || item.message || 'Live API service error; no local fallback record exists.'}
          </div>
        </div>
      )}

      {(item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK') && item.record && (
        <div className="alert-box alert-box--warning" style={{ marginBottom: '0.85rem' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
          <div style={{ fontSize: '0.84rem' }}>
            <strong>Local Fallback Notice:</strong> Live data.gov.in lookup failed (
            {item.api_error || 'API unavailable'}). Showing preserved local PostgreSQL record,
            which may be outdated.
          </div>
        </div>
      )}

      {/* CIN Decoded Segments */}
      {isCin && item.decoded && (
        <>
          <h4 style={{ margin: '0.5rem 0 0.5rem', fontSize: '0.85rem', color: 'var(--text-primary)' }}>
            Decoded CIN Attributes (from identifier structure)
          </h4>
          <div className="detail-grid">
            <div className="detail-field">
              <div className="detail-field-label">Listing Indicator (Pos 1)</div>
              <div className="detail-field-value">
                <span className="mono">{item.decoded.listing_indicator}</span> — {item.decoded.listing_status_label}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Industry / NIC Code (Pos 2–6)</div>
              <div className="detail-field-value">
                <span className="mono">{item.decoded.industry_code}</span>
                {item.decoded.industry_subclass_title
                  ? ` — ${item.decoded.industry_subclass_title}`
                  : item.decoded.industry_division_title
                    ? ` — Division ${item.decoded.industry_division_code}: ${item.decoded.industry_division_title}`
                    : ''}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">State / ROC Code (Pos 7–8)</div>
              <div className="detail-field-value">
                <span className="mono">{item.decoded.state_code}</span> — {item.decoded.state_name || 'Unmapped'}
                {item.decoded.roc_jurisdiction ? ` (${item.decoded.roc_jurisdiction})` : ''}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Incorporation Year (Pos 9–12)</div>
              <div className="detail-field-value mono">{item.decoded.incorporation_year ?? '—'}</div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Company Type (Pos 13–15)</div>
              <div className="detail-field-value">
                <span className="mono">{item.decoded.company_type_code}</span> — {item.decoded.company_type_description}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Registration No. (Pos 16–21)</div>
              <div className="detail-field-value mono">{item.decoded.registration_number}</div>
            </div>
          </div>
          {item.decoded.industry_revision_note && (
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <strong>NIC Classification Note:</strong> {item.decoded.industry_revision_note}
            </p>
          )}
        </>
      )}

      {/* LLPIN Decoded Segments */}
      {isLlpin && item.decoded && (
        <>
          <h4 style={{ margin: '0.5rem 0 0.5rem', fontSize: '0.85rem', color: 'var(--text-primary)' }}>
            LLPIN Structure Breakdown
          </h4>
          <div className="detail-grid">
            <div className="detail-field">
              <div className="detail-field-label">LLPIN Prefix</div>
              <div className="detail-field-value mono">{item.decoded.prefix}</div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Numeric Suffix</div>
              <div className="detail-field-value mono">{item.decoded.numeric_suffix}</div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">State / Year / Listing / Type</div>
              <div className="detail-field-value">Not encoded in LLPIN</div>
            </div>
          </div>
          <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <Info size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} aria-hidden="true" />
            {item.decoded.note}
          </p>
        </>
      )}

      {/* Matched Record Details (Live API for CIN, Local DB for LLP or Offline Fallback) */}
      {item.record && (
        <>
          <h4 style={{ margin: '0.5rem 0 0.5rem', fontSize: '0.85rem', color: 'var(--text-primary)' }}>
            {isLlpin
              ? 'Local PostgreSQL MCA LLP Record'
              : item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK'
                ? 'Local Fallback Company Record (May Be Outdated)'
                : 'Live data.gov.in Company Record (Not Stored in PostgreSQL)'}
          </h4>
          <div className="detail-grid">
            <div className="detail-field">
              <div className="detail-field-label">{isLlpin ? 'LLP Name' : 'Company Name'}</div>
              <div className="detail-field-value">
                {item.record.company_name || item.record.llp_name || 'Not available'}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Registration Status</div>
              <div className="detail-field-value">
                {item.record.company_status || item.record.llp_status || 'Not available'}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Registered State, District &amp; ROC</div>
              <div className="detail-field-value">
                {[item.record.registered_state, item.record.district, item.record.roc_code]
                  .filter(Boolean)
                  .join(' · ') || 'Not available'}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-field-label">Incorporation Date</div>
              <div className="detail-field-value">
                {formatIsoDate(item.record.incorporation_date)}
              </div>
            </div>
            {isCin && (
              <>
                <div className="detail-field">
                  <div className="detail-field-label">Listing &amp; Class</div>
                  <div className="detail-field-value">
                    {[item.record.listing_status, item.record.company_class]
                      .filter(Boolean)
                      .join(' · ') || 'Not available'}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Category &amp; Subcategory</div>
                  <div className="detail-field-value">
                    {[item.record.company_category, item.record.company_subcategory]
                      .filter(Boolean)
                      .join(' · ') || 'Not available'}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Authorized / Paid-up Capital</div>
                  <div className="detail-field-value">
                    {formatCurrencyINR(item.record.authorized_capital)} /{' '}
                    {formatCurrencyINR(item.record.paid_up_capital)}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">NIC / Industrial Classification</div>
                  <div className="detail-field-value">
                    {[item.record.nic_code, item.record.industrial_classification]
                      .filter(Boolean)
                      .join(' — ') || 'Not available'}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Registered Office Address</div>
                  <div className="detail-field-value">
                    {item.record.registered_office_address || 'Not available'}
                  </div>
                </div>
              </>
            )}
            {isLlpin && (
              <>
                <div className="detail-field">
                  <div className="detail-field-label">Obligation of Contribution</div>
                  <div className="detail-field-value">
                    {formatCurrencyINR(item.record.obligation_of_contribution)}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Partners / Designated</div>
                  <div className="detail-field-value">
                    {item.record.number_of_partners ?? '—'} /{' '}
                    {item.record.number_of_designated_partners ?? '—'}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Industrial Activity</div>
                  <div className="detail-field-value">
                    {item.record.industrial_activity || 'Not available'}
                  </div>
                </div>
                <div className="detail-field">
                  <div className="detail-field-label">Registered Office Address</div>
                  <div className="detail-field-value">
                    {item.record.registered_office_address || 'Not available'}
                  </div>
                </div>
              </>
            )}
            <div className="detail-field">
              <div className="detail-field-label">Data Source &amp; Last Imported</div>
              <div className="detail-field-value">
                {item.record.source?.source_name || 'Local database'} ·{' '}
                {formatIsoDate(item.record.last_verified_at)}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Errors */}
      {Array.isArray(item.errors) && item.errors.length > 0 && (
        <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
          {item.errors.map((err, idx) => (
            <div key={`${err.code}-${idx}`} className="alert-box alert-box--error">
              <div style={{ fontSize: '0.84rem' }}>
                <strong>
                  {err.field}
                  {err.position ? ` (${err.position})` : ''}:
                </strong>{' '}
                {err.reason}{' '}
                <span style={{ display: 'block', marginTop: '0.2rem', color: 'var(--text-primary)' }}>
                  How to fix: {err.remediation}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Warnings */}
      {Array.isArray(item.warnings) && item.warnings.length > 0 && (
        <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.5rem' }}>
          {item.warnings.map((warn, idx) => (
            <div key={`${warn.code}-${idx}`} className="alert-box alert-box--warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
              <div style={{ fontSize: '0.84rem' }}>
                <strong>
                  {warn.field}
                  {warn.position ? ` (${warn.position})` : ''}:
                </strong>{' '}
                {warn.reason}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Normalization Notes */}
      {Array.isArray(item.notes) && item.notes.length > 0 && (
        <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.15rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          {item.notes.map((note, idx) => (
            <li key={idx}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
