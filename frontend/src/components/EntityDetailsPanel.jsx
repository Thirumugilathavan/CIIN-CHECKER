import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { formatCurrencyINR, formatIsoDate } from '../utils/formatters';

function InfoField({ label, value, mono = false }) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return (
    <div className="entity-field">
      <div className="entity-field-label">{label}</div>
      <div className={`entity-field-value ${mono ? 'mono' : ''}`}>{value}</div>
    </div>
  );
}

export default function EntityDetailsPanel({ item, onRetry, compact = false }) {
  const [copied, setCopied] = useState(false);
  const [showStructure, setShowStructure] = useState(!item.record);

  if (!item) return null;

  const isCin = item.identifier_type === 'CIN';
  const isLlpin = item.identifier_type === 'LLPIN';
  const rec = item.record;
  const isFallback = Boolean(item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK');
  const isApiError = item.database_status === 'API_ERROR';
  const isNotFound = item.format_valid && item.database_status === 'NOT_FOUND';
  const entityName = rec?.company_name || rec?.llp_name || null;
  const regStatus = rec?.company_status || rec?.llp_status || null;
  const formattedDate = rec?.incorporation_date ? formatIsoDate(rec.incorporation_date) : null;
  const authCap = rec?.authorized_capital != null ? formatCurrencyINR(rec.authorized_capital) : null;
  const paidCap = rec?.paid_up_capital != null ? formatCurrencyINR(rec.paid_up_capital) : null;
  const contributionCap =
    rec?.obligation_of_contribution != null ? formatCurrencyINR(rec.obligation_of_contribution) : null;

  const handleCopy = async () => {
    const lines = [
      `Identifier: ${item.normalized_identifier || item.original_input}`,
      `Type: ${item.identifier_type}`,
    ];
    if (entityName) lines.push(`Name: ${entityName}`);
    if (regStatus) lines.push(`Status: ${regStatus}`);
    if (formattedDate) lines.push(`Registration Date: ${formattedDate}`);
    if (rec?.roc_code) lines.push(`ROC: ${rec.roc_code}`);
    if (rec?.registered_state) lines.push(`State: ${rec.registered_state}`);
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className={`entity-panel ${compact ? 'entity-panel--compact' : ''}`}>
      {/* Header Banner */}
      <div className="entity-header">
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <div className="entity-badges-row">
            <span className="badge badge--type">
              {isCin ? (
                <>
                  <Building2 size={12} aria-hidden="true" /> Company (CIN)
                </>
              ) : isLlpin ? (
                <>
                  <Layers size={12} aria-hidden="true" /> LLP (LLPIN)
                </>
              ) : (
                'Identifier'
              )}
            </span>

            {item.database_status === 'FOUND' && !isFallback && (
              <span className="badge badge--valid">
                <CheckCircle2 size={12} aria-hidden="true" />
                Verified
              </span>
            )}
            {isFallback && (
              <span className="badge badge--warning">
                <AlertTriangle size={12} aria-hidden="true" />
                Offline Fallback Record
              </span>
            )}
            {isNotFound && (
              <span className="badge badge--warning">
                <Info size={12} aria-hidden="true" />
                No Matching Record
              </span>
            )}
            {isApiError && (
              <span className="badge badge--invalid">
                <AlertTriangle size={12} aria-hidden="true" />
                Lookup Failed
              </span>
            )}
            {!item.format_valid && (
              <span className="badge badge--invalid">Invalid Format</span>
            )}
            {regStatus && <span className="badge badge--neutral">{regStatus}</span>}
          </div>

          <h3 className="entity-title">
            {entityName || item.normalized_identifier || item.original_input}
          </h3>

          <div className="entity-id-line">
            <span className="mono">{item.normalized_identifier || item.original_input}</span>
            {item.original_input &&
              item.normalized_identifier &&
              item.original_input.trim() !== item.normalized_identifier && (
                <span className="entity-orig-note">
                  (entered as <span className="mono">{item.original_input.trim()}</span>)
                </span>
              )}
          </div>
        </div>

        <div className="btn-group">
          {rec && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy Summary'}
            </button>
          )}
          {isApiError && onRetry && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
              <RefreshCw size={14} aria-hidden="true" />
              Try Again
            </button>
          )}
        </div>
      </div>

      {/* Contextual Alerts */}
      {isFallback && rec && (
        <div className="alert-box alert-box--warning" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            <strong>Fallback Snapshot Data:</strong> The live official data service is currently
            unavailable, so this result is shown from an earlier saved snapshot and may be outdated.
          </div>
        </div>
      )}

      {isApiError && !rec && (
        <div className="alert-box alert-box--error" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            {item.message ||
              "We couldn't retrieve the company information right now. Please try again shortly."}
          </div>
        </div>
      )}

      {isNotFound && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1rem' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            <strong>No matching record found.</strong> The identifier format is valid, however no
            matching record was returned by {isCin ? 'data.gov.in' : 'the available LLP registry'}.
            This does not mean the {isCin ? 'company' : 'LLP'} is unregistered on live MCA portals.
          </div>
        </div>
      )}

      {!item.format_valid && Array.isArray(item.errors) && item.errors.length > 0 && (
        <div className="alert-box alert-box--error" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            <strong>Format Issue:</strong> {item.errors.map((e) => e.reason).join(' ')}
          </div>
        </div>
      )}

      {/* Registry Details Sections (Only Render Non-Empty Available Fields!) */}
      {rec && isCin && (
        <div className="entity-sections">
          <div className="entity-section">
            <h4 className="entity-section-title">Registration &amp; Status</h4>
            <div className="entity-fields-grid">
              <InfoField label="CIN" value={rec.cin} mono />
              <InfoField label="Company Name" value={rec.company_name} />
              <InfoField label="Registration Date" value={formattedDate} />
              <InfoField label="Company Status" value={rec.company_status} />
              <InfoField label="Listing Status" value={rec.listing_status} />
            </div>
          </div>

          {(rec.company_category ||
            rec.company_subcategory ||
            rec.company_class ||
            authCap ||
            paidCap ||
            rec.industrial_classification) && (
            <div className="entity-section">
              <h4 className="entity-section-title">Classification &amp; Capital</h4>
              <div className="entity-fields-grid">
                <InfoField label="Company Category" value={rec.company_category} />
                <InfoField label="Company Subcategory" value={rec.company_subcategory} />
                <InfoField label="Company Class" value={rec.company_class} />
                <InfoField label="Authorized Capital" value={authCap} />
                <InfoField label="Paid-up Capital" value={paidCap} />
                <InfoField
                  label="Industrial Classification"
                  value={
                    rec.industrial_classification
                      ? rec.nic_code
                        ? `${rec.industrial_classification} (NIC ${rec.nic_code})`
                        : rec.industrial_classification
                      : rec.nic_code
                        ? `NIC ${rec.nic_code}`
                        : null
                  }
                />
              </div>
            </div>
          )}

          {(rec.roc_code || rec.registered_state || rec.registered_office_address) && (
            <div className="entity-section">
              <h4 className="entity-section-title">Jurisdiction &amp; Registered Office</h4>
              <div className="entity-fields-grid">
                <InfoField label="ROC" value={rec.roc_code} />
                <InfoField label="State" value={rec.registered_state} />
                <InfoField label="Registered Office Address" value={rec.registered_office_address} />
              </div>
            </div>
          )}
        </div>
      )}

      {rec && isLlpin && (
        <div className="entity-sections">
          <div className="entity-section">
            <h4 className="entity-section-title">LLP Registration Summary</h4>
            <div className="entity-fields-grid">
              <InfoField label="LLPIN" value={rec.llpin} mono />
              <InfoField label="LLP Name" value={rec.llp_name} />
              <InfoField label="Registration Date" value={formattedDate} />
              <InfoField label="LLP Status" value={rec.llp_status} />
            </div>
          </div>

          {(rec.roc_code ||
            rec.registered_state ||
            rec.district ||
            rec.industrial_activity ||
            rec.registered_office_address ||
            contributionCap) && (
            <div className="entity-section">
              <h4 className="entity-section-title">Jurisdiction &amp; Business Activity</h4>
              <div className="entity-fields-grid">
                <InfoField label="ROC" value={rec.roc_code} />
                <InfoField label="State" value={rec.registered_state} />
                <InfoField label="District" value={rec.district} />
                <InfoField label="Industrial Classification" value={rec.industrial_activity} />
                <InfoField label="Obligation of Contribution" value={contributionCap} />
                <InfoField label="Registered Office Address" value={rec.registered_office_address} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Structural Warnings */}
      {Array.isArray(item.warnings) && item.warnings.length > 0 && (
        <div className="alert-box alert-box--warning" style={{ marginTop: '0.85rem' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div style={{ fontSize: '0.84rem' }}>
            {item.warnings.map((w, idx) => (
              <div key={idx}>{w.reason}</div>
            ))}
          </div>
        </div>
      )}

      {/* Decoded Format Breakdown (Collapsible when entity details are already prominent) */}
      {item.format_valid && item.decoded && (
        <div className="entity-structure-wrap">
          <button
            type="button"
            className="structure-toggle-btn"
            aria-expanded={showStructure}
            onClick={() => setShowStructure((prev) => !prev)}
          >
            {showStructure ? (
              <ChevronDown size={15} aria-hidden="true" />
            ) : (
              <ChevronRight size={15} aria-hidden="true" />
            )}
            <span>
              {isCin ? 'Decoded CIN Structure Details' : 'LLPIN Format Breakdown'}
            </span>
          </button>

          {showStructure && isCin && (
            <div className="entity-fields-grid" style={{ marginTop: '0.75rem' }}>
              <InfoField
                label="Listing Indicator (Pos 1)"
                value={`${item.decoded.listing_indicator} — ${item.decoded.listing_status_label}`}
              />
              <InfoField
                label="NIC Industry Code (Pos 2–6)"
                value={
                  item.decoded.industry_subclass_title
                    ? `${item.decoded.industry_code} — ${item.decoded.industry_subclass_title}`
                    : item.decoded.industry_division_title
                      ? `${item.decoded.industry_code} — ${item.decoded.industry_division_title}`
                      : item.decoded.industry_code
                }
              />
              <InfoField
                label="Encoded State / ROC (Pos 7–8)"
                value={
                  item.decoded.state_name
                    ? `${item.decoded.state_code} — ${item.decoded.state_name}`
                    : item.decoded.state_code
                }
              />
              <InfoField label="Incorporation Year (Pos 9–12)" value={item.decoded.incorporation_year} mono />
              <InfoField
                label="Company Category (Pos 13–15)"
                value={`${item.decoded.company_type_code} — ${item.decoded.company_type_description}`}
              />
              <InfoField label="ROC Reg. Number (Pos 16–21)" value={item.decoded.registration_number} mono />
            </div>
          )}

          {showStructure && isLlpin && (
            <div style={{ marginTop: '0.75rem' }}>
              <div className="entity-fields-grid">
                <InfoField label="LLPIN Prefix" value={item.decoded.prefix} mono />
                <InfoField label="Numeric Suffix" value={item.decoded.numeric_suffix} mono />
                <InfoField label="Encoded Metadata" value="Sequential only (state/year not encoded)" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Source & Freshness Footer */}
      {(rec || isCin || isLlpin) && (
        <div className="entity-source-footer">
          <span>
            <strong>Source:</strong>{' '}
            {isLlpin
              ? 'MCA LLP Master Dataset'
              : isFallback
                ? 'Preserved Snapshot (Offline Fallback — May Be Outdated)'
                : 'Official data.gov.in RoC Company Master Data'}
          </span>
          {isCin && (
            <span>
              {item.api_updated_date
                ? `Dataset updated: ${formatIsoDate(item.api_updated_date) || item.api_updated_date} · Historical coverage baseline through 3 Nov 2023`
                : 'Historical coverage baseline noted through 3 Nov 2023; verify official filings on MCA portal'}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
