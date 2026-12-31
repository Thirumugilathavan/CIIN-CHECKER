import { useCallback, useEffect, useState } from 'react';
import { Building2, Download, Layers, Search } from 'lucide-react';
import ErrorMessage from '../components/ErrorMessage';
import LoadingSpinner from '../components/LoadingSpinner';
import ResultCard from '../components/ResultCard';
import { DatabaseBadge, ValidationBadge } from '../components/StatusBadge';
import {
  downloadCompaniesCsv,
  downloadLLPsCsv,
  getCompanies,
  getCompany,
  getLLP,
  getLLPs,
} from '../services/api';
import { formatCurrencyINR, formatIsoDate } from '../utils/formatters';

export default function Directory() {
  const [activeTab, setActiveTab] = useState('companies');

  // Single-identifier lookup state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState(null);

  // Paginated directory listing state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);

  const [listData, setListData] = useState({
    items: [],
    pagination: { page: 1, per_page: 15, total: 0, total_pages: 0 },
  });
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);

  const loadDirectory = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const params = {
        page,
        per_page: 15,
        q: searchQuery || undefined,
        status: statusFilter || undefined,
        state: stateFilter || undefined,
      };
      const data =
        activeTab === 'companies'
          ? await getCompanies({ ...params, category: categoryFilter || undefined })
          : await getLLPs({ ...params, district: districtFilter || undefined });
      setListData(data);
    } catch (err) {
      setListError(err.message || 'Unable to load directory records.');
    } finally {
      setListLoading(false);
    }
  }, [activeTab, page, searchQuery, statusFilter, stateFilter, districtFilter, categoryFilter]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setPage(1);
    setSelectedRecord(null);
    setLookupResult(null);
    setLookupError(null);
  };

  const handleSingleLookup = async (e) => {
    e.preventDefault();
    const trimmed = lookupInput.trim();
    if (!trimmed) {
      setLookupError(
        `Enter a ${activeTab === 'companies' ? '21-character CIN' : 'LLPIN (e.g. AAA-0016)'} to look up.`
      );
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = activeTab === 'companies' ? await getCompany(trimmed) : await getLLP(trimmed);
      setLookupResult(res);
    } catch (err) {
      if (err.payload && typeof err.payload === 'object' && 'validation_status' in err.payload) {
        setLookupResult(err.payload);
        if (err.status >= 500 || err.payload.database_status === 'API_ERROR') {
          setLookupError(err.payload.message || err.message || 'Live data.gov.in API lookup failed.');
        }
      } else {
        setLookupError(err.message || 'Lookup failed.');
      }
    } finally {
      setLookupLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      const params = {
        q: searchQuery || undefined,
        status: statusFilter || undefined,
        state: stateFilter || undefined,
      };
      if (activeTab === 'companies') {
        await downloadCompaniesCsv({ ...params, category: categoryFilter || undefined });
      } else {
        await downloadLLPsCsv({ ...params, district: districtFilter || undefined });
      }
    } catch (err) {
      setListError(err.message || 'CSV export failed.');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.65rem', fontWeight: 700 }}>
          Company &amp; LLP Directory Search
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Query CINs live against the official data.gov.in Company Master API (without bulk
          downloading) and search the imported PostgreSQL LLP directory.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="filter-pills" style={{ marginBottom: '1.25rem' }} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'companies'}
          className={`filter-pill ${activeTab === 'companies' ? 'filter-pill--active' : ''}`}
          onClick={() => handleTabSwitch('companies')}
        >
          <Building2
            size={14}
            style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }}
            aria-hidden="true"
          />
          Companies (CIN)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'llps'}
          className={`filter-pill ${activeTab === 'llps' ? 'filter-pill--active' : ''}`}
          onClick={() => handleTabSwitch('llps')}
        >
          <Layers
            size={14}
            style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }}
            aria-hidden="true"
          />
          Limited Liability Partnerships (LLPIN)
        </button>
      </div>

      {/* Single Identifier Direct Lookup */}
      <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
        <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
          {activeTab === 'companies'
            ? 'Single CIN Validation & Live data.gov.in API Lookup'
            : 'Single LLPIN Validation & Local MCA Database Lookup'}
        </h2>
        <p style={{ margin: '0 0 0.75rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          {activeTab === 'companies'
            ? 'Validates CIN format locally first, then queries official data.gov.in live without saving responses into PostgreSQL (existing local records are used only if the API is unreachable).'
            : 'Validates LLPIN format and looks up matching MCA LLP records from local PostgreSQL.'}
        </p>
        <form
          onSubmit={handleSingleLookup}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}
        >
          <label htmlFor="single-id-lookup" className="sr-only">
            {activeTab === 'companies' ? 'Enter 21-character CIN' : 'Enter LLPIN'}
          </label>
          <input
            id="single-id-lookup"
            type="text"
            className="form-control mono"
            style={{ flex: '1 1 260px' }}
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder={
              activeTab === 'companies' ? 'e.g. L17110MH1973PLC019786' : 'e.g. AAA-0016'
            }
          />
          <button type="submit" className="btn btn-primary" disabled={lookupLoading}>
            <Search size={15} aria-hidden="true" />
            {lookupLoading
              ? activeTab === 'companies'
                ? 'Searching data.gov.in API...'
                : 'Searching...'
              : activeTab === 'companies'
                ? 'Validate & Search Live API'
                : 'Check & Lookup'}
          </button>
        </form>

        <div style={{ marginTop: '0.85rem' }}>
          <ErrorMessage message={lookupError} onDismiss={() => setLookupError(null)} />
          {lookupLoading && (
            <LoadingSpinner
              label={
                activeTab === 'companies'
                  ? 'Searching the official data.gov.in API (live lookup, not stored)...'
                  : 'Validating and querying local PostgreSQL LLP dataset...'
              }
            />
          )}
          {lookupResult && (
            <div style={{ border: '1px solid var(--border-default)', borderRadius: 'var(--radius-sm)' }}>
              <div
                style={{
                  padding: '0.75rem 1rem',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <span className="mono" style={{ fontWeight: 700 }}>
                  {lookupResult.normalized_identifier || lookupResult.original_input}
                </span>
                <ValidationBadge status={lookupResult.validation_status} />
                <DatabaseBadge
                  status={lookupResult.database_status}
                  lookupSource={lookupResult.lookup_source}
                  isFallback={lookupResult.is_fallback}
                />
              </div>
              <ResultCard item={{ ...lookupResult, rowNumber: 1, isDuplicate: false }} />
            </div>
          )}
        </div>
      </section>

      {/* Paginated PostgreSQL Directory */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {activeTab === 'companies'
                ? 'Preserved Local Company Snapshot (Read-Only Fallback)'
                : 'Imported LLPs Directory'}
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {activeTab === 'companies'
                ? `${listData.pagination.total.toLocaleString('en-IN')} preserved snapshot records in local PostgreSQL (CIN bulk sync disabled).`
                : `${listData.pagination.total.toLocaleString('en-IN')} matching LLP records in local PostgreSQL.`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-navy btn-sm"
            onClick={handleExport}
            disabled={listData.pagination.total === 0}
          >
            <Download size={14} aria-hidden="true" />
            Export Filtered CSV
          </button>
        </div>

        <div className="form-grid" style={{ marginBottom: '1rem' }}>
          <div className="form-field">
            <label htmlFor="dir-search" className="form-label">
              Search Identifier / Name / ROC
            </label>
            <input
              id="dir-search"
              type="search"
              className="form-control"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, CIN/LLPIN, ROC, or district..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="dir-status" className="form-label">
              Registration Status
            </label>
            <input
              id="dir-status"
              type="text"
              className="form-control"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. Active"
            />
          </div>
          <div className="form-field">
            <label htmlFor="dir-state" className="form-label">
              State
            </label>
            <input
              id="dir-state"
              type="text"
              className="form-control"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. Tamil Nadu or Gujarat"
            />
          </div>
          {activeTab === 'companies' ? (
            <div className="form-field">
              <label htmlFor="dir-category" className="form-label">
                Company Category
              </label>
              <input
                id="dir-category"
                type="text"
                className="form-control"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Company limited by shares"
              />
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="dir-district" className="form-label">
                District
              </label>
              <input
                id="dir-district"
                type="text"
                className="form-control"
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Chennai or Coimbatore"
              />
            </div>
          )}
        </div>

        <ErrorMessage message={listError} onDismiss={() => setListError(null)} />

        {listLoading ? (
          <LoadingSpinner label="Loading records from PostgreSQL..." />
        ) : listData.items.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0 }}>
              {activeTab === 'companies'
                ? 'No company records match your filters in the imported dataset.'
                : 'No LLP records match your filters or none are imported yet.'}
            </p>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>{activeTab === 'companies' ? 'CIN' : 'LLPIN'}</th>
                    <th>Entity Name</th>
                    <th>Status</th>
                    <th>State</th>
                    {activeTab === 'llps' && <th>District</th>}
                    <th>ROC</th>
                    <th>Inc. Date</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {listData.items.map((row) => (
                    <tr key={row.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {row.cin || row.llpin}
                      </td>
                      <td>{row.company_name || row.llp_name || 'Name not available'}</td>
                      <td>{row.company_status || row.llp_status || '—'}</td>
                      <td>{row.registered_state || '—'}</td>
                      {activeTab === 'llps' && <td>{row.district || '—'}</td>}
                      <td>{row.roc_code || '—'}</td>
                      <td>{formatIsoDate(row.incorporation_date)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setSelectedRecord(selectedRecord?.id === row.id ? null : row)
                          }
                        >
                          {selectedRecord?.id === row.id ? 'Hide' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar">
              <span>
                Page {listData.pagination.page} of {listData.pagination.total_pages || 1}
              </span>
              <div className="btn-group">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page >= listData.pagination.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}

        {/* Selected Record Inspector */}
        {selectedRecord && (
          <div
            style={{
              marginTop: '1.25rem',
              padding: '1.15rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-subtle)',
            }}
          >
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem' }}>
              {selectedRecord.company_name || selectedRecord.llp_name || 'Name not available'} (
              <span className="mono">{selectedRecord.cin || selectedRecord.llpin}</span>)
            </h3>
            <div className="detail-grid" style={{ marginBottom: 0 }}>
              <div className="detail-field">
                <div className="detail-field-label">Status</div>
                <div className="detail-field-value">
                  {selectedRecord.company_status || selectedRecord.llp_status || 'Not available'}
                </div>
              </div>
              <div className="detail-field">
                <div className="detail-field-label">ROC, District &amp; State</div>
                <div className="detail-field-value">
                  {[selectedRecord.roc_code, selectedRecord.district, selectedRecord.registered_state]
                    .filter(Boolean)
                    .join(' · ') || 'Not available'}
                </div>
              </div>
              <div className="detail-field">
                <div className="detail-field-label">Incorporation Date</div>
                <div className="detail-field-value">
                  {formatIsoDate(selectedRecord.incorporation_date)}
                </div>
              </div>

              {activeTab === 'companies' ? (
                <>
                  <div className="detail-field">
                    <div className="detail-field-label">Category &amp; Subcategory</div>
                    <div className="detail-field-value">
                      {[selectedRecord.company_category, selectedRecord.company_subcategory]
                        .filter(Boolean)
                        .join(' · ') || 'Not available'}
                    </div>
                  </div>
                  <div className="detail-field">
                    <div className="detail-field-label">Class &amp; Listing</div>
                    <div className="detail-field-value">
                      {[selectedRecord.company_class, selectedRecord.listing_status]
                        .filter(Boolean)
                        .join(' · ') || 'Not available'}
                    </div>
                  </div>
                  <div className="detail-field">
                    <div className="detail-field-label">Authorized / Paid-up Capital</div>
                    <div className="detail-field-value">
                      {formatCurrencyINR(selectedRecord.authorized_capital)} /{' '}
                      {formatCurrencyINR(selectedRecord.paid_up_capital)}
                    </div>
                  </div>
                  <div className="detail-field">
                    <div className="detail-field-label">NIC &amp; Classification</div>
                    <div className="detail-field-value">
                      {[selectedRecord.nic_code, selectedRecord.industrial_classification]
                        .filter(Boolean)
                        .join(' — ') || 'Not available'}
                    </div>
                  </div>
                  <div className="detail-field">
                    <div className="detail-field-label">Registered Office</div>
                    <div className="detail-field-value">
                      {selectedRecord.registered_office_address || 'Not available'}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="detail-field">
                    <div className="detail-field-label">Industrial Activity</div>
                    <div className="detail-field-value">
                      {selectedRecord.industrial_activity || 'Not available'}
                    </div>
                  </div>
                  <div className="detail-field">
                    <div className="detail-field-label">Registered Office</div>
                    <div className="detail-field-value">
                      {selectedRecord.registered_office_address || 'Not available'}
                    </div>
                  </div>
                </>
              )}

              <div className="detail-field">
                <div className="detail-field-label">Data Source &amp; Sync Time</div>
                <div className="detail-field-value">
                  {selectedRecord.source?.source_name || 'Local PostgreSQL'} ·{' '}
                  {formatIsoDate(selectedRecord.last_verified_at)}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
