import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  Database,
  Download,
  Eye,
  FileUp,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import CompanyApiImportPanel from '../components/CompanyApiImportPanel';
import ErrorMessage from '../components/ErrorMessage';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  cancelCompanyMasterImport,
  downloadImportRejectedCsv,
  getCompanyImportStatus,
  getDataSources,
  getImportHistory,
  getStatistics,
  pauseCompanyMasterImport,
  previewDatasetFile,
  testCompanyMasterApi,
  uploadLlpDataset,
} from '../services/api';
import { formatIsoDate } from '../utils/formatters';

export default function Datasets({ health, onRefreshSystem }) {
  const [adminToken, setAdminToken] = useState('');
  const [llpFile, setLlpFile] = useState(null);

  // Preview & Column Mapping state
  const [previewData, setPreviewData] = useState(null);
  const [columnMapping, setColumnMapping] = useState({});
  const [previewLoading, setPreviewLoading] = useState(false);

  const [uploadProgress, setUploadProgress] = useState(0);
  const [dbStats, setDbStats] = useState(null);
  const [imports, setImports] = useState([]);
  const [sources, setSources] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [actionLoading, setActionLoading] = useState('');
  const [actionResult, setActionResult] = useState(null);
  const [error, setError] = useState(null);
  const [expandedImportId, setExpandedImportId] = useState(null);

  // Live CIN Policy & Historical Company Job Telemetry state
  const [jobStatusData, setJobStatusData] = useState(null);
  const [apiTestResult, setApiTestResult] = useState(null);
  const [testingApi, setTestingApi] = useState(false);
  const [controlLoading, setControlLoading] = useState('');

  const loadMetadata = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const [impRes, srcRes, statsRes, jobStatusRes] = await Promise.all([
        getImportHistory({ page: 1, per_page: 20 }),
        getDataSources(),
        getStatistics(),
        getCompanyImportStatus().catch(() => null),
      ]);
      setImports(impRes.items || []);
      setSources(srcRes.sources || []);
      setDbStats(statsRes);
      if (jobStatusRes) {
        setJobStatusData(jobStatusRes);
      }
    } catch (err) {
      setError(err.message || 'Failed to load dataset history.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const handleRefreshJobStatus = async () => {
    try {
      const res = await getCompanyImportStatus();
      setJobStatusData(res);
    } catch (err) {
      setError(err.message || 'Failed to refresh company import status.');
    }
  };

  const handleTestApiConnection = async () => {
    setTestingApi(true);
    setError(null);
    try {
      const res = await testCompanyMasterApi(adminToken);
      setApiTestResult(res);
    } catch (err) {
      setApiTestResult(null);
      setError(err.message || 'Failed to verify data.gov.in API connection.');
    } finally {
      setTestingApi(false);
    }
  };

  const handlePauseImport = async (importId) => {
    setControlLoading('pause');
    setError(null);
    try {
      await pauseCompanyMasterImport(importId, adminToken);
      await handleRefreshJobStatus();
    } catch (err) {
      setError(err.message || 'Failed to pause job.');
    } finally {
      setControlLoading('');
    }
  };

  const handleCancelImport = async (importId) => {
    if (!window.confirm('Stop and cancel this bulk import job?')) {
      return;
    }
    setControlLoading('cancel');
    setError(null);
    try {
      await cancelCompanyMasterImport(importId, adminToken);
      await loadMetadata();
    } catch (err) {
      setError(err.message || 'Failed to cancel job.');
    } finally {
      setControlLoading('');
    }
  };

  const handleLlpFileSelectAndPreview = async (file) => {
    setLlpFile(file);
    if (!file) {
      return;
    }

    setPreviewLoading(true);
    setError(null);
    try {
      const res = await previewDatasetFile(file, 'llp', adminToken);
      setPreviewData(res);
      setColumnMapping(res.auto_mapping || {});
    } catch (err) {
      setPreviewData(null);
      setError(err.message || 'Failed to preview selected file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleMappingChange = (targetKey, sourceHeader) => {
    setColumnMapping((prev) => {
      const next = { ...prev };
      if (!sourceHeader) {
        delete next[targetKey];
      } else {
        next[targetKey] = sourceHeader;
      }
      return next;
    });
  };

  const handleLlpUpload = async (e) => {
    e.preventDefault();
    if (!llpFile) {
      setError('Choose a .csv or .xlsx file for LLP dataset upload.');
      return;
    }
    setActionLoading('llp-upload');
    setUploadProgress(0);
    setError(null);
    setActionResult(null);
    try {
      const res = await uploadLlpDataset(
        llpFile,
        adminToken,
        columnMapping,
        (pct) => setUploadProgress(pct)
      );
      setActionResult(res.import_record);
      setLlpFile(null);
      setPreviewData(null);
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
          Dataset Management &amp; Live API Status
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          CIN lookups run live via the official data.gov.in API (bulk download disabled); LLPIN
          records are managed in local PostgreSQL via verified CSV/XLSX imports.
        </p>
      </div>

      {/* Actual PostgreSQL & Architecture Cards */}
      <section className="stats-grid" style={{ marginBottom: '1.25rem' }} aria-label="PostgreSQL record totals">
        <div className="stat-card">
          <div className="stat-label"><span>CIN Lookup Source</span></div>
          <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '0.2rem' }}>
            Live API (data.gov.in)
          </div>
          <div className="stat-meta">On-demand lookup · Bulk sync disabled</div>
        </div>
        <div className="stat-card">
          <div className="stat-label"><span>Preserved Company Snapshot</span></div>
          <div className="stat-value">
            {dbStats ? dbStats.total_companies.toLocaleString('en-IN') : '—'}
          </div>
          <div className="stat-meta">Local fallback only · Not auto-cached</div>
        </div>
        <div className="stat-card stat-card--valid">
          <div className="stat-label"><span>PostgreSQL LLPs</span></div>
          <div className="stat-value">
            {dbStats ? dbStats.total_llps.toLocaleString('en-IN') : '—'}
          </div>
          <div className="stat-meta">Active local MCA LLP dataset</div>
        </div>
        <div className="stat-card stat-card--found">
          <div className="stat-label"><span>LLP Upload Limit</span></div>
          <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '0.2rem' }}>
            25 MB / 100k rows
          </div>
          <div className="stat-meta">Multipart FormData streaming</div>
        </div>
      </section>

      {/* Security / Admin Auth Notice */}
      <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
        <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
          <h2 className="panel-title">
            <KeyRound
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            Administrative Access Control
          </h2>
          <span className="badge badge--neutral">
            Mode: {health?.api_readiness?.auth_mode || 'unknown'}
          </span>
        </div>
        <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Credentials and the data.gov.in API key remain strictly server-side. If{' '}
          <code>ADMIN_IMPORT_TOKEN</code> is configured on the backend, enter it below before
          testing API connectivity or uploading LLP datasets.
        </p>
        <div style={{ maxWidth: '420px' }}>
          <label htmlFor="admin-import-token" className="form-label">
            Optional Admin Token (<code>X-Admin-Token</code>)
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

      {/* Live CIN Policy & Historical Company Job Reference */}
      <CompanyApiImportPanel
        jobStatusData={jobStatusData}
        apiTestResult={apiTestResult}
        testingApi={testingApi}
        controlLoading={controlLoading}
        onTestApi={handleTestApiConnection}
        onPause={handlePauseImport}
        onCancel={handleCancelImport}
        onRefreshStatus={handleRefreshJobStatus}
        onDownloadRejected={(id) => downloadImportRejectedCsv(id)}
      />

      {/* LLP Upload Progress & Result Summary */}
      {actionLoading === 'llp-upload' && (
        <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ marginBottom: '0.5rem', fontWeight: 600, fontSize: '0.9rem' }}>
            {uploadProgress < 100
              ? `Uploading LLP dataset file (${uploadProgress}%)...`
              : 'File uploaded — validating and upserting LLP batches into PostgreSQL...'}
          </div>
          <div className="dist-bar-track" style={{ height: '10px' }}>
            <div className="dist-bar-fill" style={{ width: `${uploadProgress}%` }} />
          </div>
        </section>
      )}

      {actionResult && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1.25rem' }}>
          <div style={{ flex: 1 }}>
            <strong>LLP Import Completed ({actionResult.status}):</strong> Total{' '}
            {actionResult.total_records.toLocaleString('en-IN')}, inserted{' '}
            {actionResult.inserted_records.toLocaleString('en-IN')}, updated{' '}
            {actionResult.updated_records.toLocaleString('en-IN')}, skipped duplicates/unchanged{' '}
            {actionResult.skipped_records.toLocaleString('en-IN')}, failed{' '}
            {actionResult.failed_records.toLocaleString('en-IN')}.
          </div>
          {(actionResult.failed_records > 0 || actionResult.rejected_count > 0) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadImportRejectedCsv(actionResult.id)}
            >
              <Download size={14} aria-hidden="true" />
              Download Rejected CSV
            </button>
          )}
        </div>
      )}

      {/* Two Clear Workflows: Live CIN Info vs LLP Master Data Upload */}
      <div className="two-col-grid" style={{ marginBottom: '1.25rem' }}>
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <Cloud
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            CIN Lookups (No Bulk Download)
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Bulk CIN ingestion from <code>data.gov.in</code> is permanently disabled to avoid
            storing millions of rows locally. Individual CIN searches validate locally and query{' '}
            <code>data.gov.in</code> live via <code>filters[CIN]</code> without saving responses to
            PostgreSQL.
          </p>
          <Link to="/directory" className="btn btn-primary btn-sm">
            Open Live CIN Search
          </Link>
        </section>

        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <FileUp
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            LLP Master Data Upload (PostgreSQL)
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Supports official MCA CDM LLP exports (<code>mcacdm.nic.in/company-master-details</code>
            ) up to 25 MB / 100,000 rows with auto &amp; manual column mapping and non-destructive
            upserts.
          </p>

          <form onSubmit={handleLlpUpload} style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="form-field">
              <label htmlFor="llp-file-input" className="form-label">Select .csv or .xlsx File</label>
              <input
                id="llp-file-input"
                type="file"
                accept=".csv,.xlsx"
                className="form-control"
                onChange={(e) => handleLlpFileSelectAndPreview(e.target.files?.[0] || null)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-navy"
              disabled={Boolean(actionLoading) || previewLoading || !llpFile}
            >
              {actionLoading === 'llp-upload' ? 'Uploading...' : 'Upload LLP Dataset'}
            </button>
          </form>
        </section>
      </div>

      {/* File Preview & Column Mapping Panel */}
      {previewLoading && <LoadingSpinner label="Parsing LLP file preview and detecting columns..." />}

      {previewData && (
        <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Eye
                  size={16}
                  style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
                  aria-hidden="true"
                />
                File Preview &amp; Column Mapping ({previewData.filename})
              </h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {(previewData.file_size_bytes / (1024 * 1024)).toFixed(2)} MB ·{' '}
                {previewData.total_rows.toLocaleString('en-IN')} rows detected ·{' '}
                {previewData.headers.length} columns
              </p>
            </div>
            <span className="badge badge--type">Target: LLP Master Table</span>
          </div>

          <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.9rem' }}>
            Automatic &amp; Manual Column Mapping
          </h3>
          <div className="form-grid" style={{ marginBottom: '1rem' }}>
            {previewData.target_fields.map((tf) => (
              <div key={tf.key} className="form-field">
                <label htmlFor={`map-${tf.key}`} className="form-label">
                  {tf.label}
                </label>
                <select
                  id={`map-${tf.key}`}
                  className="form-control"
                  value={columnMapping[tf.key] || ''}
                  onChange={(e) => handleMappingChange(tf.key, e.target.value)}
                >
                  <option value="">-- Not mapped --</option>
                  {previewData.headers.map((hdr) => (
                    <option key={hdr} value={hdr}>
                      {hdr}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.9rem' }}>
            Sample Rows Preview (First {previewData.sample_rows.length} rows)
          </h3>
          <div className="table-scroll">
            <table className="results-table">
              <thead>
                <tr>
                  {previewData.headers.map((hdr) => (
                    <th key={hdr}>{hdr}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewData.sample_rows.map((row, idx) => (
                  <tr key={idx}>
                    {previewData.headers.map((hdr) => (
                      <td key={hdr}>{row[hdr] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Registered Data Sources */}
      <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
        <div className="panel-header">
          <h2 className="panel-title">
            <Database
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            Registered Data Sources
          </h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadMetadata}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {sources.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            No data sources registered yet.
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
                    <td className="mono">{src.company_count.toLocaleString('en-IN')}</td>
                    <td className="mono">{src.llp_count.toLocaleString('en-IN')}</td>
                    <td>{formatIsoDate(src.last_synced_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Historical & Active Import History */}
      <section className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Dataset Import History &amp; Error Reports</h2>
        </div>

        {loadingHistory ? (
          <LoadingSpinner label="Loading import logs..." />
        ) : imports.length === 0 ? (
          <div className="empty-state">No import runs recorded yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="results-table" style={{ minWidth: '860px' }}>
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
                          <div
                            style={{
                              fontSize: '0.76rem',
                              color: 'var(--text-secondary)',
                              wordBreak: 'break-all',
                            }}
                          >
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
                                : imp.status === 'RUNNING' || imp.status === 'QUEUED'
                                  ? 'badge--type'
                                  : imp.status === 'PARTIAL' ||
                                      imp.status === 'PAUSED' ||
                                      imp.status === 'PAUSING' ||
                                      imp.status === 'INTERRUPTED'
                                    ? 'badge--warning'
                                    : 'badge--invalid'
                            }`}
                          >
                            {imp.status}
                          </span>
                        </td>
                        <td className="mono">{imp.total_records.toLocaleString('en-IN')}</td>
                        <td className="mono">{imp.inserted_records.toLocaleString('en-IN')}</td>
                        <td className="mono">{imp.updated_records.toLocaleString('en-IN')}</td>
                        <td className="mono">{(imp.skipped_records ?? 0).toLocaleString('en-IN')}</td>
                        <td className="mono">{imp.failed_records.toLocaleString('en-IN')}</td>
                        <td>{formatIsoDate(imp.completed_at || imp.imported_at)}</td>
                        <td>
                          <div className="btn-group">
                            {imp.error_summary && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setExpandedImportId(isOpen ? null : imp.id)}
                              >
                                {isOpen ? 'Hide' : 'Details'}
                              </button>
                            )}
                            {(imp.failed_records > 0 || imp.rejected_count > 0) && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => downloadImportRejectedCsv(imp.id)}
                              >
                                <Download size={13} aria-hidden="true" />
                                CSV
                              </button>
                            )}
                          </div>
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
