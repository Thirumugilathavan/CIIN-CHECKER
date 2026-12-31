import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import { exportResultsToCsv } from '../utils/exportCSV';
import ResultCard from './ResultCard';
import { DatabaseBadge, TypeBadge, ValidationBadge } from './StatusBadge';

function getDisplayState(item) {
  if (item.record?.registered_state) {
    return item.record.registered_state;
  }
  if (item.identifier_type === 'CIN' && item.decoded?.state_name) {
    return `${item.decoded.state_name} (${item.decoded.state_code})`;
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not encoded';
  }
  return '—';
}

function getDisplayYear(item) {
  if (item.record?.registration_year) {
    return item.record.registration_year;
  }
  if (item.identifier_type === 'CIN' && item.decoded?.incorporation_year) {
    return item.decoded.incorporation_year;
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not encoded';
  }
  return '—';
}

function getDisplayCompanyType(item) {
  if (item.record?.company_category) {
    return item.record.company_category;
  }
  if (item.identifier_type === 'CIN' && item.decoded?.company_type_code) {
    return item.decoded.company_type_code;
  }
  if (item.identifier_type === 'LLPIN') {
    return 'Not applicable';
  }
  return '—';
}

export default function ResultsTable({ results }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [expandedRows, setExpandedRows] = useState({});

  const filteredResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return results.filter((item) => {
      if (statusFilter === 'valid' && !item.format_valid) return false;
      if (statusFilter === 'invalid' && item.format_valid) return false;
      if (statusFilter === 'found' && item.database_status !== 'FOUND') return false;
      if (statusFilter === 'not_found' && item.database_status !== 'NOT_FOUND') return false;

      if (typeFilter !== 'all' && item.identifier_type !== typeFilter) return false;

      if (!query) return true;
      const haystack = [
        item.original_input,
        item.normalized_identifier,
        item.record?.company_name,
        item.record?.llp_name,
        item.decoded?.state_name,
        item.decoded?.company_type_code,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [results, searchQuery, statusFilter, typeFilter]);

  const toggleRow = (rowKey) => {
    setExpandedRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }));
  };

  return (
    <section className="panel-card" aria-labelledby="results-heading">
      <div className="panel-header">
        <div>
          <h2 id="results-heading" className="panel-title">
            Validation &amp; Lookup Results
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Showing {filteredResults.length} of {results.length} submitted identifiers.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-navy btn-sm"
          onClick={() => exportResultsToCsv(filteredResults)}
          disabled={filteredResults.length === 0}
        >
          <Download size={15} aria-hidden="true" />
          Export CSV ({filteredResults.length})
        </button>
      </div>

      <div className="results-toolbar">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-icon" aria-hidden="true" />
          <label htmlFor="results-search" className="sr-only">
            Search validation results
          </label>
          <input
            id="results-search"
            type="search"
            className="search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by CIN, LLPIN, company, or state..."
          />
        </div>

        <div className="filter-pills" role="group" aria-label="Filter by status">
          {[
            { id: 'all', label: 'All' },
            { id: 'valid', label: 'Valid' },
            { id: 'invalid', label: 'Invalid' },
            { id: 'found', label: 'Found' },
            { id: 'not_found', label: 'Not Found' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`filter-pill ${statusFilter === tab.id ? 'filter-pill--active' : ''}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="filter-pills" role="group" aria-label="Filter by identifier type">
          {[
            { id: 'all', label: 'All Types' },
            { id: 'CIN', label: 'CIN' },
            { id: 'LLPIN', label: 'LLPIN' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`filter-pill ${typeFilter === tab.id ? 'filter-pill--active' : ''}`}
              onClick={() => setTypeFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredResults.length === 0 ? (
        <div className="empty-state" style={{ padding: '1.75rem 1rem' }}>
          No results match the selected filters or search query.
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <div className="desktop-table-wrap table-scroll">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Original Input</th>
                  <th>Type</th>
                  <th>Format Status</th>
                  <th>Database Status</th>
                  <th>Company / LLP Name</th>
                  <th>Reg. Status</th>
                  <th>State</th>
                  <th>Year</th>
                  <th>Company Type</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((item) => {
                  const rowKey = `${item.rowNumber}-${item.original_input}`;
                  const isExpanded = Boolean(expandedRows[rowKey]);
                  const entityName = item.record?.company_name || item.record?.llp_name || '—';
                  const regStatus = item.record?.company_status || item.record?.llp_status || '—';

                  return (
                    <Fragment key={rowKey}>
                      <tr>
                        <td>
                          <div className="mono" style={{ fontWeight: 600 }}>
                            {item.original_input.trim() || item.original_input}
                          </div>
                          {item.isDuplicate && (
                            <span style={{ fontSize: '0.73rem', color: 'var(--warning-text)' }}>
                              Duplicate ({item.duplicateCount}×)
                            </span>
                          )}
                        </td>
                        <td>
                          <TypeBadge type={item.identifier_type} />
                        </td>
                        <td>
                          <ValidationBadge status={item.validation_status} />
                        </td>
                        <td>
                          <DatabaseBadge
                            status={item.database_status}
                            lookupSource={item.lookup_source}
                            isFallback={item.is_fallback}
                          />
                        </td>
                        <td>{entityName}</td>
                        <td>{regStatus}</td>
                        <td>{getDisplayState(item)}</td>
                        <td className="mono">{getDisplayYear(item)}</td>
                        <td>{getDisplayCompanyType(item)}</td>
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
                            {isExpanded ? 'Hide' : 'Details'}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="expanded-row">
                          <td colSpan={10}>
                            <ResultCard item={item} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="mobile-cards-list">
            {filteredResults.map((item) => {
              const rowKey = `mobile-${item.rowNumber}-${item.original_input}`;
              const isExpanded = Boolean(expandedRows[rowKey]);
              const entityName = item.record?.company_name || item.record?.llp_name || null;

              return (
                <article key={rowKey} className="mobile-result-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '0.92rem', wordBreak: 'break-all' }}>
                      {item.normalized_identifier || item.original_input}
                    </div>
                    <TypeBadge type={item.identifier_type} />
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', margin: '0.55rem 0' }}>
                    <ValidationBadge status={item.validation_status} />
                    <DatabaseBadge status={item.database_status} />
                  </div>

                  {entityName && (
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                      {entityName}
                    </div>
                  )}

                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
                    {item.message}
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                    aria-expanded={isExpanded}
                    onClick={() => toggleRow(rowKey)}
                  >
                    {isExpanded ? 'Hide Details' : 'View Decoded & Database Details'}
                  </button>

                  {isExpanded && (
                    <div style={{ marginTop: '0.75rem' }}>
                      <ResultCard item={item} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
