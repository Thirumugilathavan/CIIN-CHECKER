import { Fragment, useCallback, useEffect, useState } from 'react';
import { CloudDownload, Database, FileUp, KeyRound, RefreshCw } from 'lucide-react';
import ErrorMessage from '../components/ErrorMessage';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  getDataSources,
  getImportHistory,
  importCompanyMaster,
  uploadCompanyDataset,
  uploadLlpDataset,
} from '../services/api';
import { formatIsoDate } from '../utils/formatters';

export default function Datasets({ health, onRefreshSystem }) {
  const [adminToken, setAdminToken] = useState('');
  const [limit, setLimit] = useState(10);
  const [pageSize, setPageSize] = useState(10);
  const [offset, setOffset] = useState(0);

  const [companyFile, setCompanyFile] = useState(null);
  const [llpFile, setLlpFile] = useState(null);

  const [imports, setImports] = useState([]);
  const [sources, setSources] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [actionLoading, setActionLoading] = useState('');
  const [actionResult, setActionResult] = useState(null);
  const [error, setError] = useState(null);
  const [expandedImportId, setExpandedImportId] = useState(null);

  const loadMetadata = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const [impRes, srcRes] = await Promise.all([
        getImportHistory({ page: 1, per_page: 20 }),
        getDataSources(),
      ]);
      setImports(impRes.items || []);
      setSources(srcRes.sources || []);
    } catch (err) {
      setError(err.message || 'Failed to load dataset history.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const handleApiImport = async (e) => {
    e.preventDefault();
    setActionLoading('api');
    setError(null);
    setActionResult(null);
    try {
      const res = await importCompanyMaster(
        { limit: Number(limit), page_size: Number(pageSize), offset: Number(offset) },
        adminToken
      );
      setActionResult(res.import_record);
      await loadMetadata();
      await onRefreshSystem?.();
    } catch (err) {
      setError(err.message || 'Company master API import failed.');
    } finally {
      setActionLoading('');
    }
  };

  const handleCompanyUpload = async (e) => {
    e.preventDefault();
    if (!companyFile) {
      setError('Choose a .csv or .xlsx file for Company dataset upload.');
      return;
    }
    setActionLoading('company-upload');
    setError(null);
    setActionResult(null);
    try {
      const res = await uploadCompanyDataset(companyFile, adminToken);
      setActionResult(res.import_record);
      setCompanyFile(null);
      await loadMetadata();
      await onRefreshSystem?.();
    } catch (err) {
      setError(err.message || 'Company file upload failed.');
    } finally {
      setActionLoading('');
    }
  };

  const handleLlpUpload = async (e) => {
    e.preventDefault();
    if (!llpFile) {
      setError('Choose a .csv or .xlsx file for LLP dataset upload.');
      return;
    }
    setActionLoading('llp-upload');
    setError(null);
    setActionResult(null);
    try {
      const res = await uploadLlpDataset(llpFile, adminToken);
      setActionResult(res.import_record);
      setLlpFile(null);
      await loadMetadata();
      await onRefreshSystem?.();
    } catch (err) {
      setError(err.message || 'LLP file upload failed.');
    } finally {
      setActionLoading('');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.65rem', fontWeight: 700 }}>
          Dataset Management &amp; Imports
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Run controlled data.gov.in API imports, upload official MCA CSV/XLSX exports, and audit import logs.
        </p>
      </div>

      {/* Security / Admin Auth Notice */}
      <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
        <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
          <h2 className="panel-title">
            <KeyRound size={16} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} aria-hidden="true" />
            Administrative Access Control
          </h2>
          <span className="badge badge--neutral">
            Mode: {health?.api_readiness?.auth_mode || 'unknown'}
          </span>
        </div>
        <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Import endpoints keep database credentials and the data.gov.in API key strictly server-side.
          In development without <code>ADMIN_IMPORT_TOKEN</code>, imports are restricted to localhost loopback.
          If <code>ADMIN_IMPORT_TOKEN</code> is configured on the backend, enter it below (kept in browser memory only).
        </p>
        <div style={{ maxWidth: '420px' }}>
          <label htmlFor="admin-import-token" className="form-label">
            Optional Admin Import Token (<code>X-Admin-Token</code>)
          </label>
          <input
            id="admin-import-token"
            type="password"
            className="form-control"
            value={adminToken}
            onChange={(e) => setAdminToken(e.target.value)}
            placeholder="Leave blank if using local dev loopback mode"
            autoComplete="off"
          />
        </div>
      </section>

      <ErrorMessage message={error} onDismiss={() => setError(null)} />

      {actionResult && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1.25rem' }}>
          <div>
            <strong>Import Completed ({actionResult.status}):</strong> Fetched{' '}
            {actionResult.total_records}, inserted {actionResult.inserted_records}, updated{' '}
            {actionResult.updated_records}, skipped duplicates {actionResult.skipped_records}, failed{' '}
            {actionResult.failed_records}.
          </div>
        </div>
      )}

      {/* Three Import Workflows */}
      <div className="three-col-grid">
        {/* 1. data.gov.in Company Master API */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <CloudDownload size={16} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} aria-hidden="true" />
            data.gov.in Company API
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Controlled paginated fetch from official RoC Company Master Data (capped at 100 records per request).
            Portal notes baseline coverage up to 3 Nov 2023 alongside periodic updates.
          </p>

          <form onSubmit={handleApiImport} style={{ display: 'grid', gap: '0.65rem' }}>
            <div className="form-field">
              <label htmlFor="api-limit" className="form-label">Record Limit (1–100)</label>
              <input
                id="api-limit"
                type="number"
                min={1}
                max={100}
                className="form-control"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="api-page-size" className="form-label">Batch Page Size (1–100)</label>
              <input
                id="api-page-size"
                type="number"
                min={1}
                max={100}
                className="form-control"
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="api-offset" className="form-label">Starting Offset</label>
              <input
                id="api-offset"
                type="number"
                min={0}
                className="form-control"
                value={offset}
                onChange={(e) => setOffset(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={Boolean(actionLoading)}
            >
              {actionLoading === 'api' ? 'Importing...' : 'Run Controlled API Import'}
            </button>
          </form>
        </section>

        {/* 2. Company CSV/XLSX Upload */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <FileUp size={16} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} aria-hidden="true" />
            Company CSV / XLSX Upload
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Upload official company master CSV or Excel files (max 5 MB, 5,000 rows). Requires{' '}
            <code>CIN</code> and <code>CompanyName</code> columns; supports upsert by CIN.
          </p>

          <form onSubmit={handleCompanyUpload} style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="form-field">
              <label htmlFor="company-file-input" className="form-label">Select .csv or .xlsx File</label>
              <input
                id="company-file-input"
                type="file"
                accept=".csv,.xlsx"
                className="form-control"
                onChange={(e) => setCompanyFile(e.target.files?.[0] || null)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-navy"
              disabled={Boolean(actionLoading) || !companyFile}
            >
              {actionLoading === 'company-upload' ? 'Uploading...' : 'Upload Company Dataset'}
            </button>
          </form>
        </section>

        {/* 3. LLP CSV/XLSX Upload */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <FileUp size={16} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} aria-hidden="true" />
            LLP Master Data Upload
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Official MCA CDM LLP Master Details (<code>mcacdm.nic.in/company-master-details</code>) require manual
            CAPTCHA download. Export CSV/XLSX and upload here (requires <code>LLPIN</code> and{' '}
            <code>LLP Name</code> columns).
          </p>

          <form onSubmit={handleLlpUpload} style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="form-field">
              <label htmlFor="llp-file-input" className="form-label">Select .csv or .xlsx File</label>
              <input
                id="llp-file-input"
                type="file"
                accept=".csv,.xlsx"
                className="form-control"
                onChange={(e) => setLlpFile(e.target.files?.[0] || null)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-navy"
              disabled={Boolean(actionLoading) || !llpFile}
            >
              {actionLoading === 'llp-upload' ? 'Uploading...' : 'Upload LLP Dataset'}
            </button>
          </form>
        </section>
      </div>

      {/* Registered Data Sources */}
      <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
        <div className="panel-header">
          <h2 className="panel-title">
            <Database size={16} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} aria-hidden="true" />
            Registered Data Sources
          </h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadMetadata}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {sources.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            No data sources registered yet. Run an import above to record provenance metadata.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="results-table" style={{ minWidth: '640px' }}>
              <thead>
                <tr>
                  <th>Source Name</th>
                  <th>Type</th>
                  <th>Companies</th>
                  <th>LLPs</th>
                  <th>Last Synced</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((src) => (
                  <tr key={src.id}>
                    <td>
                      <strong>{src.source_name}</strong>
                      {src.description && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          {src.description}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge--type">{src.source_type}</span>
                    </td>
                    <td className="mono">{src.company_count}</td>
                    <td className="mono">{src.llp_count}</td>
                    <td>{formatIsoDate(src.last_synced_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Import History */}
      <section className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Dataset Import History &amp; Failure Reports</h2>
        </div>

        {loadingHistory ? (
          <LoadingSpinner label="Loading import logs..." />
        ) : imports.length === 0 ? (
          <div className="empty-state">No import runs recorded yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="results-table" style={{ minWidth: '780px' }}>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Dataset &amp; File/Resource</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Fetched</th>
                  <th>Inserted</th>
                  <th>Updated</th>
                  <th>Skipped</th>
                  <th>Failed</th>
                  <th>Completed</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((imp) => {
                  const isOpen = expandedImportId === imp.id;
                  return (
                    <Fragment key={imp.id}>
                      <tr>
                        <td className="mono">#{imp.id}</td>
                        <td>
                          <strong>{imp.dataset_name}</strong>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                            {imp.filename}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge--type">{imp.import_type}</span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              imp.status === 'COMPLETED'
                                ? 'badge--valid'
                                : imp.status === 'PARTIAL'
                                  ? 'badge--warning'
                                  : 'badge--invalid'
                            }`}
                          >
                            {imp.status}
                          </span>
                        </td>
                        <td className="mono">{imp.total_records}</td>
                        <td className="mono">{imp.inserted_records}</td>
                        <td className="mono">{imp.updated_records}</td>
                        <td className="mono">{imp.skipped_records ?? 0}</td>
                        <td className="mono">{imp.failed_records}</td>
                        <td>{formatIsoDate(imp.completed_at || imp.imported_at)}</td>
                        <td>
                          {imp.error_summary ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setExpandedImportId(isOpen ? null : imp.id)}
                            >
                              {isOpen ? 'Hide' : 'View'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                      {isOpen && imp.error_summary && (
                        <tr className="expanded-row">
                          <td colSpan={11}>
                            <div className="detail-panel">
                              <pre
                                className="mono"
                                style={{
                                  margin: 0,
                                  fontSize: '0.78rem',
                                  whiteSpace: 'pre-wrap',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {JSON.stringify(imp.error_summary, null, 2)}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
