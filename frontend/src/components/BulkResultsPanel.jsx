import { Fragment, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Info,
  Search,
} from 'lucide-react';
import { exportResultsToCsv } from '../utils/exportCSV';
import { getVerificationMeta } from '../utils/verificationStatus';
import EntityDetailsPanel from './EntityDetailsPanel';

export default function BulkResultsPanel({ results, summary }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedRows, setExpandedRows] = useState({});

  const filteredResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return results.filter((item) => {
      const meta = getVerificationMeta(item);
      if (statusFilter !== 'all' && meta.filterKey !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        item.original_input,
        item.normalized_identifier,
        item.identifier_type,
        meta.entityNameDisplay,
        meta.badgeLabel,
        meta.registrationStatusDisplay,
        item.record?.registered_state,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [results, searchQuery, statusFilter]);

  const toggleRow = (key) => {
    setExpandedRows((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="bulk-results-stack">
      {/* 5-Metric Summary Bar */}
      <section aria-label="Bulk verification summary" className="bulk-summary-grid">
        <div className="stat-card">
          <div className="stat-label">Total Submitted</div>
          <div className="stat-value">{summary.total}</div>
          <div className="stat-meta">
            {summary.duplicateRows > 0
              ? `${summary.duplicateRows} duplicate entry`
              : 'All rows processed'}
          </div>
        </div>

        <div className="stat-card stat-card--valid">
          <div className="stat-label">Record Found</div>
          <div className="stat-value">{summary.verified}</div>
          <div className="stat-meta">
            {summary.nameUnavailableCount > 0
              ? `${summary.nameUnavailableCount} name unavailable`
              : summary.fallbackCount > 0
                ? `${summary.fallbackCount} offline fallback`
                : 'Matched records'}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">No Match</div>
          <div className="stat-value">{summary.notFound}</div>
          <div className="stat-meta">Valid format, no match</div>
        </div>

        <div className="stat-card stat-card--invalid">
          <div className="stat-label">Invalid Input</div>
          <div className="stat-value">{summary.invalid}</div>
          <div className="stat-meta">Format errors caught</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Lookup Failed</div>
          <div className="stat-value">{summary.failed}</div>
          <div className="stat-meta">Service error / timeout</div>
        </div>
      </section>

      <section className="panel-card" aria-labelledby="bulk-results-heading">
        <div className="panel-header">
          <div>
            <h2 id="bulk-results-heading" className="panel-title">
              Verification Results
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Showing {filteredResults.length} of {results.length} submitted identifiers.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => exportResultsToCsv(filteredResults)}
            disabled={filteredResults.length === 0}
          >
            <Download size={14} aria-hidden="true" />
            Export Results CSV
          </button>
        </div>

        <div className="results-toolbar">
          <div className="search-input-wrap">
            <Search size={15} className="search-input-icon" aria-hidden="true" />
            <label htmlFor="bulk-results-filter" className="sr-only">
              Search verification results
            </label>
            <input
              id="bulk-results-filter"
              type="search"
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by CIN, LLPIN, entity name, or status..."
            />
          </div>

          <div className="filter-pills" role="group" aria-label="Filter by verification status">
            {[
              ['all', 'All'],
              ['verified', 'Verified / Record found'],
              ['not_found', 'No Match'],
              ['invalid', 'Invalid'],
              ['failed', 'Failed'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`filter-pill ${statusFilter === val ? 'filter-pill--active' : ''}`}
                onClick={() => setStatusFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="results-scope-note">
          Coverage: CINs check <code className="mono">data.gov.in</code> live (baseline through 3 Nov 2023);
          LLPINs search 25,259 indexed Tamil Nadu MCA LLP records.
        </p>

        {filteredResults.length === 0 ? (
          <div className="empty-state">
            No submitted identifiers match your current search or filter.
          </div>
        ) : (
          <>
            {/* Desktop / Laptop 6-Column Results Table */}
            <div className="desktop-table-wrap table-scroll">
              <table className="results-table" style={{ minWidth: '760px' }}>
                <thead>
                  <tr>
                    <th>Input Identifier</th>
                    <th>Identifier Type</th>
                    <th>Entity Name</th>
                    <th>Verification Status</th>
                    <th>Registration Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResults.map((item) => {
                    const rowKey = `${item.rowNumber}-${item.original_input}`;
                    const isExpanded = Boolean(expandedRows[rowKey]);
                    const meta = getVerificationMeta(item);

                    return (
                      <Fragment key={rowKey}>
                        <tr>
                          <td>
                            <div className="mono" style={{ fontWeight: 600 }}>
                              {item.normalized_identifier || item.original_input.trim()}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                              Row #{item.rowNumber}
                              {item.isDuplicate ? ` · Duplicate (${item.duplicateCount}×)` : ''}
                            </div>
                          </td>
                          <td>
                            <span className="badge badge--type">{item.identifier_type}</span>
                          </td>
                          <td>
                            {meta.hasRecord ? (
                              <span
                                className={meta.entityNameMissing ? 'missing-name-text' : ''}
                                style={!meta.entityNameMissing ? { fontWeight: 500 } : undefined}
                              >
                                {meta.entityNameDisplay}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                                {meta.detailNote}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="status-cell-inline">
                              <span className={`badge ${meta.badgeClass}`}>
                                {meta.code === 'RECORD_FOUND' || meta.code === 'NAME_UNAVAILABLE' ? (
                                  meta.isFallback ? (
                                    <AlertTriangle size={12} aria-hidden="true" />
                                  ) : (
                                    <CheckCircle2 size={12} aria-hidden="true" />
                                  )
                                ) : meta.code === 'INVALID_INPUT' || meta.code === 'LOOKUP_FAILED' ? (
                                  <AlertTriangle size={12} aria-hidden="true" />
                                ) : (
                                  <Info size={12} aria-hidden="true" />
                                )}
                                {meta.badgeLabel}
                              </span>
                              {meta.secondaryLabel && (
                                <span className="status-subnote status-subnote--warning">
                                  <span>{meta.secondaryLabel}</span>
                                  {meta.entityNameMissing && (
                                    <span className="info-tooltip-wrap">
                                      <button
                                        type="button"
                                        className="info-tooltip-trigger"
                                        aria-label="Why is the entity name unavailable?"
                                        aria-describedby={`tip-${rowKey}`}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Escape') {
                                            e.currentTarget.blur();
                                          }
                                        }}
                                      >
                                        <Info size={11} aria-hidden="true" />
                                      </button>
                                      <span id={`tip-${rowKey}`} role="tooltip" className="info-tooltip-bubble">
                                        Record matched in the MCA dataset, but the source name field is null/blank.
                                      </span>
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>{meta.hasRecord ? meta.registrationStatusDisplay : '—'}</td>
                          <td>
                            {meta.hasRecord ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-expanded={isExpanded}
                                onClick={() => toggleRow(rowKey)}
                              >
                                {isExpanded ? (
                                  <ChevronDown size={14} aria-hidden="true" />
                                ) : (
                                  <ChevronRight size={14} aria-hidden="true" />
                                )}
                                {isExpanded ? 'Hide Details' : 'View Details'}
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                        </tr>

                        {isExpanded && meta.hasRecord && (
                          <tr className="expanded-row">
                            <td colSpan={6} style={{ padding: '0.85rem' }}>
                              <EntityDetailsPanel item={item} compact />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (<= 768px) */}
            <div className="mobile-cards-list">
              {filteredResults.map((item) => {
                const rowKey = `m-${item.rowNumber}-${item.original_input}`;
                const isExpanded = Boolean(expandedRows[rowKey]);
                const meta = getVerificationMeta(item);

                return (
                  <article key={rowKey} className="mobile-result-card">
                    <div className="mobile-card-head">
                      <div style={{ minWidth: 0 }}>
                        <div className="mono mobile-card-id">
                          {item.normalized_identifier || item.original_input.trim()}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          Row #{item.rowNumber} · {item.identifier_type}
                          {item.isDuplicate ? ` · Duplicate (${item.duplicateCount}×)` : ''}
                        </div>
                      </div>
                      <div className="status-cell-inline status-cell-inline--end">
                        <span className={`badge ${meta.badgeClass}`}>{meta.badgeLabel}</span>
                        {meta.secondaryLabel && (
                          <span className="status-subnote status-subnote--warning">
                            {meta.secondaryLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className={meta.entityNameMissing ? 'missing-name-text' : ''}
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: meta.hasRecord && !meta.entityNameMissing ? 600 : 400,
                        color: meta.hasRecord ? 'var(--text-primary)' : 'var(--text-secondary)',
                        marginBottom: '0.4rem',
                      }}
                    >
                      {meta.hasRecord ? meta.entityNameDisplay : meta.detailNote}
                    </div>

                    {meta.hasRecord && (
                      <div
                        style={{
                          fontSize: '0.82rem',
                          color: 'var(--text-secondary)',
                          marginBottom: '0.65rem',
                        }}
                      >
                        Registration Status: <strong>{meta.registrationStatusDisplay}</strong>
                      </div>
                    )}

                    {meta.hasRecord && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ width: '100%' }}
                        aria-expanded={isExpanded}
                        onClick={() => toggleRow(rowKey)}
                      >
                        {isExpanded ? 'Hide Details' : 'View Details'}
                      </button>
                    )}

                    {isExpanded && meta.hasRecord && (
                      <div style={{ marginTop: '0.75rem' }}>
                        <EntityDetailsPanel item={item} compact />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
