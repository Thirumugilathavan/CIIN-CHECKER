import {
  Activity,
  AlertTriangle,
  CloudDownload,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Wifi,
} from 'lucide-react';
import { formatIsoDate } from '../utils/formatters';

const RESOURCE_ID = '4dbe5667-7b6b-41d7-82af-211562424d9a';
const ACTIVE_STATUSES = new Set(['QUEUED', 'RUNNING', 'PAUSING']);

function getStatusBadgeClass(status) {
  if (status === 'COMPLETED') return 'badge--valid';
  if (status === 'RUNNING' || status === 'QUEUED') return 'badge--type';
  if (status === 'PAUSED' || status === 'PAUSING' || status === 'PARTIAL' || status === 'INTERRUPTED') {
    return 'badge--warning';
  }
  return 'badge--invalid';
}

export default function CompanyApiImportPanel({
  jobStatusData,
  apiTestResult,
  batchSize,
  setBatchSize,
  targetLimit,
  setTargetLimit,
  offset,
  setOffset,
  testingApi,
  controlLoading,
  onTestApi,
  onStart,
  onPause,
  onResume,
  onCancel,
  onRetryFailed,
  onRefreshStatus,
  onDownloadRejected,
}) {
  const job = jobStatusData?.job || null;
  const recentBatches = jobStatusData?.recent_batches || [];
  const isActive = Boolean(job && ACTIVE_STATUSES.has(job.status));
  const canResume = Boolean(jobStatusData?.can_resume);
  const failedBatchesCount = job?.failed_batches_count || 0;
  const progressPct =
    job && typeof job.progress_percent === 'number' ? job.progress_percent : null;

  return (
    <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            <CloudDownload
              size={17}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.45rem' }}
              aria-hidden="true"
            />
            Official data.gov.in Company Master Sync (Resumable Background Import)
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Source: <strong>data.gov.in</strong> · Resource ID:{' '}
            <code className="mono">{RESOURCE_ID}</code> · Historical coverage reported through{' '}
            <strong>3 November 2023</strong> (not a live MCA register).
          </p>
        </div>

        <div className="btn-group">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onTestApi}
            disabled={testingApi}
          >
            <Wifi size={14} aria-hidden="true" />
            {testingApi ? 'Testing API...' : 'Test API Connection'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRefreshStatus}
            disabled={Boolean(controlLoading)}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh Status
          </button>
        </div>
      </div>

      {/* API Connection Status Banner */}
      {apiTestResult && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1rem' }}>
          <div style={{ flex: 1, fontSize: '0.85rem' }}>
            <strong>API Connected ({apiTestResult.api_status || 'ok'}):</strong>{' '}
            {apiTestResult.total_available != null
              ? `${Number(apiTestResult.total_available).toLocaleString('en-IN')} total records reported`
              : 'Connected'}{' '}
            · Updated Date: <span className="mono">{apiTestResult.updated_date || 'N/A'}</span> ·
            Latency: <span className="mono">{apiTestResult.latency_ms ?? '—'} ms</span> ·
            Recommended batch: <span className="mono">{apiTestResult.recommended_batch_size}</span>{' '}
            (max <span className="mono">{apiTestResult.max_batch_size}</span>)
            {apiTestResult.estimated_full_runtime_hours
              ? ` · Estimated full-dataset runtime via paginated JSON API: ~${apiTestResult.estimated_full_runtime_hours} hrs`
              : ''}
          </div>
        </div>
      )}

      {/* Job Launch Controls */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
        className="form-grid"
        style={{ marginBottom: '1rem', alignItems: 'end' }}
      >
        <div className="form-field">
          <label htmlFor="sync-batch-size" className="form-label">
            Batch Page Size (1–500)
          </label>
          <input
            id="sync-batch-size"
            type="number"
            min={1}
            max={500}
            className="form-control"
            value={batchSize}
            onChange={(e) => setBatchSize(e.target.value)}
            disabled={isActive}
          />
        </div>
        <div className="form-field">
          <label htmlFor="sync-limit" className="form-label">
            Record Limit (Optional — blank for full)
          </label>
          <input
            id="sync-limit"
            type="number"
            min={1}
            className="form-control"
            placeholder="e.g. 200 or blank for full"
            value={targetLimit}
            onChange={(e) => setTargetLimit(e.target.value)}
            disabled={isActive}
          />
        </div>
        <div className="form-field">
          <label htmlFor="sync-offset" className="form-label">
            Starting Offset
          </label>
          <input
            id="sync-offset"
            type="number"
            min={0}
            className="form-control"
            value={offset}
            onChange={(e) => setOffset(e.target.value)}
            disabled={isActive}
          />
        </div>
        <div className="btn-group" style={{ paddingBottom: '0.1rem' }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isActive || Boolean(controlLoading)}
          >
            <Play size={14} aria-hidden="true" />
            {controlLoading === 'start' ? 'Starting...' : 'Start Import'}
          </button>

          {isActive && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onPause(job?.id)}
              disabled={Boolean(controlLoading) || job?.status === 'PAUSING'}
            >
              <Pause size={14} aria-hidden="true" />
              {job?.status === 'PAUSING' ? 'Pausing...' : 'Pause'}
            </button>
          )}

          {canResume && (
            <button
              type="button"
              className="btn btn-navy"
              onClick={() => onResume(job?.id)}
              disabled={Boolean(controlLoading)}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {controlLoading === 'resume' ? 'Resuming...' : `Resume (Offset ${job?.current_offset})`}
            </button>
          )}

          {(isActive || canResume) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onCancel(job?.id)}
              disabled={Boolean(controlLoading)}
            >
              <Square size={14} aria-hidden="true" />
              Cancel
            </button>
          )}

          {!isActive && failedBatchesCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onRetryFailed(job?.id)}
              disabled={Boolean(controlLoading)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Retry Failed ({failedBatchesCount})
            </button>
          )}
        </div>
      </form>

      {/* Durable Job Progress Telemetry */}
      {!job ? (
        <div className="empty-state">
          No company master API import job recorded yet. Run a test connection or start a batch
          sync above.
        </div>
      ) : (
        <div
          style={{
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '1rem',
            backgroundColor: 'var(--surface-muted, #f8fafc)',
          }}
        >
          <div className="panel-header" style={{ marginBottom: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <Activity size={16} aria-hidden="true" />
              <strong>Job #{job.id}</strong>
              <span className={`badge ${getStatusBadgeClass(job.status)}`}>{job.status}</span>
              <span className="badge badge--neutral">{job.job_mode || 'SYNC'}</span>
              {jobStatusData?.worker_alive && (
                <span className="badge badge--valid">Worker Active (Polling 2s)</span>
              )}
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              {progressPct !== null ? `${progressPct.toFixed(2)}%` : 'Progress pending'}
            </div>
          </div>

          {progressPct !== null && (
            <div className="dist-bar-track" style={{ height: '10px', marginBottom: '0.85rem' }}>
              <div className="dist-bar-fill" style={{ width: `${Math.min(100, progressPct)}%` }} />
            </div>
          )}

          <div className="stats-grid" style={{ marginBottom: '0.85rem' }}>
            <div className="stat-card">
              <div className="stat-label">API Total Reported</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {job.api_total_records != null
                  ? Number(job.api_total_records).toLocaleString('en-IN')
                  : '—'}
              </div>
              <div className="stat-meta">Updated: {job.api_updated_date || 'N/A'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Processed / Offset</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {Number(job.total_records || 0).toLocaleString('en-IN')}
              </div>
              <div className="stat-meta">
                Next offset: <span className="mono">{job.current_offset ?? 0}</span> · Pages:{' '}
                <span className="mono">{job.pages_processed ?? 0}</span>
              </div>
            </div>
            <div className="stat-card stat-card--valid">
              <div className="stat-label">Inserted / Updated</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {Number(job.inserted_records || 0).toLocaleString('en-IN')} /{' '}
                {Number(job.updated_records || 0).toLocaleString('en-IN')}
              </div>
              <div className="stat-meta">
                Skipped: {Number(job.skipped_records || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Failed / Last Batch</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {Number(job.failed_records || 0).toLocaleString('en-IN')} rows
              </div>
              <div className="stat-meta">
                Last batch: {formatIsoDate(job.last_successful_batch_at || job.completed_at)}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span>Started: {formatIsoDate(job.started_at)}</span>
            <span>Completed: {formatIsoDate(job.completed_at)}</span>
            {(job.failed_records > 0 || job.rejected_count > 0) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onDownloadRejected(job.id)}
              >
                <Download size={13} aria-hidden="true" />
                Download Rejected Records CSV
              </button>
            )}
          </div>

          {job.last_error && (
            <div className="alert-box alert-box--error" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
              <div style={{ fontSize: '0.84rem' }}>
                <strong>Last Error:</strong> {job.last_error}
              </div>
            </div>
          )}

          {recentBatches.length > 0 && (
            <div style={{ marginTop: '0.9rem' }}>
              <h3 style={{ margin: '0 0 0.45rem', fontSize: '0.86rem' }}>
                Recent Batch Telemetry (Latest {recentBatches.length})
              </h3>
              <div className="table-scroll">
                <table className="results-table" style={{ minWidth: '640px' }}>
                  <thead>
                    <tr>
                      <th>Batch #</th>
                      <th>Offset</th>
                      <th>Limit</th>
                      <th>Fetched</th>
                      <th>Inserted</th>
                      <th>Updated</th>
                      <th>Skipped</th>
                      <th>Failed</th>
                      <th>Status</th>
                      <th>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="mono">#{b.batch_number}</td>
                        <td className="mono">{b.offset}</td>
                        <td className="mono">{b.batch_limit}</td>
                        <td className="mono">{b.records_fetched}</td>
                        <td className="mono">{b.inserted_records}</td>
                        <td className="mono">{b.updated_records}</td>
                        <td className="mono">{b.skipped_records}</td>
                        <td className="mono">{b.failed_records}</td>
                        <td>
                          <span
                            className={`badge ${
                              b.status === 'COMPLETED' ? 'badge--valid' : 'badge--invalid'
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td className="mono">{b.duration_ms != null ? `${b.duration_ms} ms` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
