import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  CloudDownload,
  Database,
  Download,
  Eye,
  FileUp,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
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
  importCompanyMaster,
  pauseCompanyMasterImport,
  previewDatasetFile,
  resumeCompanyMasterImport,
  retryCompanyMasterFailedBatches,
  startCompanyMasterImport,
  testCompanyMasterApi,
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

  // Preview & Column Mapping state
  const [previewData, setPreviewData] = useState(null);
  const [previewKind, setPreviewKind] = useState('llp');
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

  // Resumable Company API Sync Console state
  const [syncBatchSize, setSyncBatchSize] = useState(100);
  const [syncTargetLimit, setSyncTargetLimit] = useState('100');
  const [syncOffset, setSyncOffset] = useState(0);
  const [jobStatusData, setJobStatusData] = useState(null);
  const [apiTestResult, setApiTestResult] = useState(null);
  const [testingApi, setTestingApi] = useState(false);
  const [controlLoading, setControlLoading] = useState('');
  const wasActiveRef = useRef(false);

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

  const activeJobStatus = jobStatusData?.job?.status;
  useEffect(() => {
    const isActive =
      activeJobStatus === 'QUEUED' ||
      activeJobStatus === 'RUNNING' ||
      activeJobStatus === 'PAUSING';

    if (wasActiveRef.current && !isActive) {
      loadMetadata();
      onRefreshSystem?.();
    }
    wasActiveRef.current = isActive;

    if (!isActive) {
      return undefined;
    }

    const timer = setInterval(async () => {
      try {
        const res = await getCompanyImportStatus();
        setJobStatusData(res);
      } catch {
        // Ignore transient poll errors; next interval retries cleanly
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [activeJobStatus, loadMetadata, onRefreshSystem]);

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

  const handleStartBackgroundImport = async () => {
    setControlLoading('start');
    setError(null);
    try {
      await startCompanyMasterImport(
        {
          batch_size: Number(syncBatchSize) || 100,
          limit: syncTargetLimit === '' ? null : Number(syncTargetLimit),
          offset: Number(syncOffset) || 0,
        },
        adminToken
      );
      await loadMetadata();
    } catch (err) {
      setError(err.message || 'Failed to start company master import.');
    } finally {
      setControlLoading('');
    }
  };

  const handlePauseImport = async (importId) => {
    setControlLoading('pause');
    setError(null);
    try {
      await pauseCompanyMasterImport(importId, adminToken);
      await handleRefreshJobStatus();
    } catch (err) {
      setError(err.message || 'Failed to pause company master import.');
    } finally {
      setControlLoading('');
    }
  };

  const handleResumeImport = async (importId) => {
    setControlLoading('resume');
    setError(null);
    try {
      await resumeCompanyMasterImport(
        {
          import_id: importId,
          batch_size: Number(syncBatchSize) || null,
          limit: syncTargetLimit === '' ? null : Number(syncTargetLimit),
        },
        adminToken
      );
      await loadMetadata();
    } catch (err) {
      setError(err.message || 'Failed to resume company master import.');
    } finally {
      setControlLoading('');
    }
  };

  const handleCancelImport = async (importId) => {
    if (!window.confirm('Cancel this company master import? Committed batches will be preserved.')) {
      return;
    }
    setControlLoading('cancel');
    setError(null);
    try {
      await cancelCompanyMasterImport(importId, adminToken);
      await loadMetadata();
    } catch (err) {
      setError(err.message || 'Failed to cancel company master import.');
    } finally {
      setControlLoading('');
    }
  };

  const handleRetryFailedBatches = async (importId) => {
    setControlLoading('retry');
    setError(null);
    try {
      await retryCompanyMasterFailedBatches(importId, adminToken);
      await loadMetadata();
    } catch (err) {
      setError(err.message || 'Failed to retry failed batches.');
    } finally {
      setControlLoading('');
    }
  };

  const handleFileSelectAndPreview = async (file, kind) => {
    if (kind === 'company') {
      setCompanyFile(file);
    } else {
      setLlpFile(file);
    }
    if (!file) {
      return;
    }

    setPreviewLoading(true);
    setPreviewKind(kind);
    setError(null);
    try {
      const res = await previewDatasetFile(file, kind, adminToken);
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

  const handleApiImport = async (e) => {
    e.preventDefault();
    setActionLoading('api');
    setUploadProgress(0);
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
    setUploadProgress(0);
    setError(null);
    setActionResult(null);
    try {
      const activeMapping = previewKind === 'company' ? columnMapping : null;
      const res = await uploadCompanyDataset(
        companyFile,
        adminToken,
        activeMapping,
        (pct) => setUploadProgress(pct)
      );
      setActionResult(res.import_record);
      setCompanyFile(null);
      setPreviewData(null);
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
    setUploadProgress(0);
    setError(null);
    setActionResult(null);
    try {
      const activeMapping = previewKind === 'llp' ? columnMapping : null;
      const res = await uploadLlpDataset(
        llpFile,
        adminToken,
        activeMapping,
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
          Dataset Management &amp; Imports
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Preview CSV/XLSX files, review column mappings, import official Company &amp; LLP records
          into PostgreSQL, and download rejected-record reports.
        </p>
      </div>

      {/* Actual PostgreSQL Counts */}
      <section className="stats-grid" style={{ marginBottom: '1.25rem' }} aria-label="PostgreSQL record totals">
        <div className="stat-card">
          <div className="stat-label"><span>PostgreSQL Companies</span></div>
          <div className="stat-value">
            {dbStats ? dbStats.total_companies.toLocaleString('en-IN') : '—'}
          </div>
          <div className="stat-meta">Imported CIN records</div>
        </div>
        <div className="stat-card">
          <div className="stat-label"><span>PostgreSQL LLPs</span></div>
          <div className="stat-value">
            {dbStats ? dbStats.total_llps.toLocaleString('en-IN') : '—'}
          </div>
          <div className="stat-meta">Imported LLPIN records</div>
        </div>
        <div className="stat-card stat-card--valid">
          <div className="stat-label"><span>Completed Imports</span></div>
          <div className="stat-value">
            {dbStats ? (dbStats.import_summary?.total_imports ?? imports.length) : '—'}
          </div>
          <div className="stat-meta">Tracked in `dataset_imports`</div>
        </div>
        <div className="stat-card stat-card--found">
          <div className="stat-label"><span>Upload Limit</span></div>
          <div className="stat-value" style={{ fontSize: '1.3rem', paddingTop: '0.2rem' }}>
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
          Import endpoints keep database credentials and the data.gov.in API key strictly server-side.
          If <code>ADMIN_IMPORT_TOKEN</code> is configured on the backend, enter it below before
          previewing or importing files.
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

      {/* Durable Resumable Company Master Sync Console */}
      <CompanyApiImportPanel
        jobStatusData={jobStatusData}
        apiTestResult={apiTestResult}
        batchSize={syncBatchSize}
        setBatchSize={setSyncBatchSize}
        targetLimit={syncTargetLimit}
        setTargetLimit={setSyncTargetLimit}
        offset={syncOffset}
        setOffset={setSyncOffset}
        testingApi={testingApi}
        controlLoading={controlLoading}
        onTestApi={handleTestApiConnection}
        onStart={handleStartBackgroundImport}
        onPause={handlePauseImport}
        onResume={handleResumeImport}
        onCancel={handleCancelImport}
        onRetryFailed={handleRetryFailedBatches}
        onRefreshStatus={handleRefreshJobStatus}
        onDownloadRejected={(id) => downloadImportRejectedCsv(id)}
      />

      {/* Progress Banner */}
      {actionLoading && (
        <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ marginBottom: '0.5rem', fontWeight: 600, fontSize: '0.9rem' }}>
            {actionLoading === 'api'
              ? 'Importing from data.gov.in API...'
              : uploadProgress < 100
                ? `Uploading dataset file (${uploadProgress}%)...`
                : 'File uploaded — validating and upserting batches into PostgreSQL...'}
          </div>
          {actionLoading !== 'api' && (
            <div className="dist-bar-track" style={{ height: '10px' }}>
              <div className="dist-bar-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
        </section>
      )}

      {/* Import Result Summary */}
      {actionResult && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1.25rem' }}>
          <div style={{ flex: 1 }}>
            <strong>Import Completed ({actionResult.status}):</strong> Total{' '}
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

      {/* Three Import Workflows */}
      <div className="three-col-grid">
        {/* 1. data.gov.in Company Master API */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <CloudDownload
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            data.gov.in Company API
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Controlled fetch from official RoC Company Master Data (capped at 100 records/request).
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
            <button type="submit" className="btn btn-primary" disabled={Boolean(actionLoading)}>
              {actionLoading === 'api' ? 'Importing...' : 'Run Controlled API Import'}
            </button>
          </form>
        </section>

        {/* 2. Company CSV/XLSX Upload */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <FileUp
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            Company CSV / XLSX Upload
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Select a <code>.csv</code> or <code>.xlsx</code> company file (up to 25 MB) to preview
            columns and adjust mappings before importing.
          </p>

          <form onSubmit={handleCompanyUpload} style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="form-field">
              <label htmlFor="company-file-input" className="form-label">Select .csv or .xlsx File</label>
              <input
                id="company-file-input"
                type="file"
                accept=".csv,.xlsx"
                className="form-control"
                onChange={(e) => handleFileSelectAndPreview(e.target.files?.[0] || null, 'company')}
              />
            </div>
            <button
              type="submit"
              className="btn btn-navy"
              disabled={Boolean(actionLoading) || previewLoading || !companyFile}
            >
              {actionLoading === 'company-upload' ? 'Uploading...' : 'Upload Company Dataset'}
            </button>
          </form>
        </section>

        {/* 3. LLP CSV/XLSX Upload */}
        <section className="panel-card">
          <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
            <FileUp
              size={16}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }}
              aria-hidden="true"
            />
            LLP Master Data Upload
          </h2>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Supports official MCA CDM LLP exports (<code>mcacdm.nic.in/company-master-details</code>
            ) up to 25 MB / 100,000 rows with auto &amp; manual column mapping.
          </p>

          <form onSubmit={handleLlpUpload} style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="form-field">
              <label htmlFor="llp-file-input" className="form-label">Select .csv or .xlsx File</label>
              <input
                id="llp-file-input"
                type="file"
                accept=".csv,.xlsx"
                className="form-control"
                onChange={(e) => handleFileSelectAndPreview(e.target.files?.[0] || null, 'llp')}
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
      {previewLoading && <LoadingSpinner label="Parsing file preview and detecting columns..." />}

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
            <span className="badge badge--type">
              Target: {previewKind === 'llp' ? 'LLP Master Table' : 'Company Master Table'}
            </span>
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

      {/* Import History */}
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
