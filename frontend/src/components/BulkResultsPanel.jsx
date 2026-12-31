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
import EntityDetailsPanel from './EntityDetailsPanel';

function getUiStatus(item) {
  if (!item.format_valid) {
    return { key: 'invalid', label: 'Invalid input', badgeClass: 'badge--invalid' };
  }
  if (item.database_status === 'FOUND') {
    if (item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK') {
      return { key: 'verified', label: 'Fallback data', badgeClass: 'badge--warning' };
    }
    return { key: 'verified', label: 'Verified', badgeClass: 'badge--valid' };
  }
  if (item.database_status === 'API_ERROR') {
    return { key: 'failed', label: 'Lookup failed', badgeClass: 'badge--invalid' };
  }
  if (item.database_status === 'PENDING') {
    return { key: 'pending', label: 'Checking...', badgeClass: 'badge--neutral' };
  }
  return { key: 'not_found', label: 'No matching record', badgeClass: 'badge--not-found' };
}

export default function BulkResultsPanel({ results, summary, notice }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedRows, setExpandedRows] = useState({});

  const filteredResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return results.filter((item) => {
      const uiStatus = getUiStatus(item);
      if (statusFilter !== 'all' && uiStatus.key !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        item.original_input,
        item.normalized_identifier,
        item.record?.company_name,
        item.record?.llp_name,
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
    <div style={{ display: 'grid', gap: '1.15rem' }}>
      {notice && (
        <div className="alert-box alert-box--info">
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>{notice}</div>
        </div>
      )}

      {/* 5-Metric Summary Bar */}
      <section aria-label="Bulk verification summary" className="bulk-summary-grid">
        <div className="stat-card">
          <div className="stat-label">Total Submitted</div>
          <div className="stat-value">{summary.total}</div>
          <div className="stat-meta">
            {summary.duplicateRows > 0
              ? `${summary.duplicateRows} duplicate entry note`
              : 'All rows processed'}
          </div>
        </div>

        <div className="stat-card stat-card--valid">
          <div className="stat-label">Verified</div>
          <div className="stat-value">{summary.verified}</div>
          <div className="stat-meta">
            {summary.fallbackCount > 0 ? `${summary.fallbackCount} offline fallback` : 'Matched records'}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">No Matching Record</div>
          <div className="stat-value">{summary.notFound}</div>
          <div className="stat-meta">Valid format, no match</div>
        </div>

        <div className="stat-card stat-card--invalid">
          <div className="stat-label">Invalid Input</div>
          <div className="stat-value">{summary.invalid}</div>
          <div className="stat-meta">Format errors caught</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Failed Lookups</div>
          <div className="stat-value">{summary.failed}</div>
          <div className="stat-meta">Service unavailable / timeout</div>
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
              placeholder="Filter by CIN, LLPIN, or company name..."
            />
          </div>

          <div className="filter-pills" role="group" aria-label="Filter by verification status">
            {[
              ['all', 'All'],
              ['verified', 'Verified'],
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

        {filteredResults.length === 0 ? (
          <div className="empty-state">
            No submitted identifiers match your current search or filter.
          </div>
        ) : (
          <>
            {/* Desktop / Laptop Clean 5-Column Table */}
            <div className="desktop-table-wrap table-scroll">
              <table className="results-table" style={{ minWidth: '680px' }}>
                <thead>
                  <tr>
                    <th>Input Identifier</th>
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
                    const uiStatus = getUiStatus(item);
                    const entityName = item.record?.company_name || item.record?.llp_name;
                    const regStatus = item.record?.company_status || item.record?.llp_status;

                    return (
                      <Fragment key={rowKey}>
                        <tr>
                          <td>
                            <div className="mono" style={{ fontWeight: 600 }}>
                              {item.normalized_identifier || item.original_input.trim()}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              Row #{item.rowNumber} · {item.identifier_type}
                              {item.isDuplicate ? ` · Duplicate (${item.duplicateCount}×)` : ''}
                            </div>
                          </td>
                          <td>
                            {entityName ? (
                              <span style={{ fontWeight: 500 }}>{entityName}</span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                                {!item.format_valid
                                  ? item.errors?.[0]?.reason || 'Invalid identifier format'
                                  : item.database_status === 'API_ERROR'
                                    ? 'Lookup failed'
                                    : 'No matching record'}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${uiStatus.badgeClass}`}>
                              {uiStatus.key === 'verified' && !item.is_fallback && (
                                <CheckCircle2 size={12} aria-hidden="true" />
                              )}
                              {(uiStatus.key === 'invalid' || uiStatus.key === 'failed') && (
                                <AlertTriangle size={12} aria-hidden="true" />
                              )}
                              {uiStatus.label}
                            </span>
                          </td>
                          <td>{regStatus || '—'}</td>
                          <td>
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
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="expanded-row">
                            <td colSpan={5} style={{ padding: '0.85rem' }}>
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
                const uiStatus = getUiStatus(item);
                const entityName = item.record?.company_name || item.record?.llp_name;
                const regStatus = item.record?.company_status || item.record?.llp_status;

                return (
                  <article key={rowKey} className="mobile-result-card">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.5rem',
                        marginBottom: '0.45rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="mono" style={{ fontWeight: 700, wordBreak: 'break-all' }}>
                          {item.normalized_identifier || item.original_input.trim()}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          Row #{item.rowNumber} · {item.identifier_type}
                          {item.isDuplicate ? ` · Duplicate (${item.duplicateCount}×)` : ''}
                        </div>
                      </div>
                      <span className={`badge ${uiStatus.badgeClass}`}>{uiStatus.label}</span>
                    </div>

                    <div style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                      {entityName ||
                        (!item.format_valid
                          ? item.errors?.[0]?.reason || 'Invalid identifier format'
                          : item.database_status === 'API_ERROR'
                            ? 'Lookup failed'
                            : 'No matching record')}
                    </div>

                    {regStatus && (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
                        Status: <strong>{regStatus}</strong>
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ width: '100%' }}
                      aria-expanded={isExpanded}
                      onClick={() => toggleRow(rowKey)}
                    >
                      {isExpanded ? 'Hide Details' : 'View Details'}
                    </button>

                    {isExpanded && (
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
