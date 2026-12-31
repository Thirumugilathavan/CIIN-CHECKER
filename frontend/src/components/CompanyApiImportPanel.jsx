import {
  Activity,
  Cloud,
  Download,
  Pause,
  RefreshCw,
  ShieldAlert,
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
  testingApi,
  controlLoading,
  onTestApi,
  onPause,
  onCancel,
  onRefreshStatus,
  onDownloadRejected,
}) {
  const job = jobStatusData?.job || null;
  const recentBatches = jobStatusData?.recent_batches || [];
  const isActive = Boolean(job && ACTIVE_STATUSES.has(job.status));
  const progressPct =
    job && typeof job.progress_percent === 'number' ? job.progress_percent : null;

  return (
    <section className="panel-card" style={{ marginBottom: '1.25rem' }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            <Cloud
              size={17}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.45rem' }}
              aria-hidden="true"
            />
            CIN Data Architecture — Live data.gov.in API Mode (Bulk Download Disabled)
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Source: <strong>data.gov.in</strong> · Resource ID:{' '}
            <code className="mono">{RESOURCE_ID}</code> · Historical coverage noted through{' '}
            <strong>3 November 2023</strong> (not a guaranteed live MCA register).
          </p>
        </div>

        <div className="btn-group">
          <span className="badge badge--warning">CIN Bulk Import Disabled</span>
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

      {/* Policy Notice */}
      <div className="alert-box alert-box--info" style={{ marginBottom: '1rem' }}>
        <ShieldAlert size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
        <div style={{ flex: 1, fontSize: '0.85rem' }}>
          <strong>Live CIN Lookup Policy Active:</strong> Bulk downloading of millions of CIN
          records into PostgreSQL is disabled, and automatic/scheduled CIN downloads are off. Every
          CIN lookup queries the official <code className="mono">data.gov.in</code> API on demand
          without saving results into PostgreSQL. Existing preserved company rows (
          <strong>{(jobStatusData?.total_companies_in_db ?? 0).toLocaleString('en-IN')}</strong>) and
          historical import logs are kept intact solely for read-only reference and offline API fallback.
        </div>
      </div>

      {/* Emergency Stop Controls (shown only if a legacy worker were somehow active) */}
      {isActive && (
        <div className="btn-group" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onPause(job?.id)}
            disabled={Boolean(controlLoading) || job?.status === 'PAUSING'}
          >
            <Pause size={14} aria-hidden="true" />
            Pause Active Job
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onCancel(job?.id)}
            disabled={Boolean(controlLoading)}
          >
            <Square size={14} aria-hidden="true" />
            Stop &amp; Cancel Job
          </button>
        </div>
      )}

      {/* API Connection Test Banner */}
      {apiTestResult && (
        <div className="alert-box alert-box--info" style={{ marginBottom: '1rem' }}>
          <div style={{ flex: 1, fontSize: '0.85rem' }}>
            <strong>Live API Connected ({apiTestResult.api_status || 'ok'}):</strong>{' '}
            {apiTestResult.total_available != null
              ? `${Number(apiTestResult.total_available).toLocaleString('en-IN')} total records searchable on data.gov.in`
              : 'Connected'}{' '}
            · Updated Date: <span className="mono">{apiTestResult.updated_date || 'N/A'}</span> ·
            Latency: <span className="mono">{apiTestResult.latency_ms ?? '—'} ms</span> · Lookup
            Mode: <span className="mono">{apiTestResult.cin_lookup_mode || 'LIVE_DATA_GOV_API'}</span>
          </div>
        </div>
      )}

      {/* Historical Company Job Reference */}
      {job && (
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
              <strong>Last Recorded Historical Company Sync (#{job.id})</strong>
              <span className={`badge ${getStatusBadgeClass(job.status)}`}>{job.status}</span>
              <span className="badge badge--neutral">Historical Archive</span>
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              {progressPct !== null ? `${progressPct.toFixed(2)}%` : 'Archived'}
            </div>
          </div>

          <div className="stats-grid" style={{ marginBottom: '0.85rem' }}>
            <div className="stat-card">
              <div className="stat-label">API Total Searchable</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {job.api_total_records != null
                  ? Number(job.api_total_records).toLocaleString('en-IN')
                  : '—'}
              </div>
              <div className="stat-meta">Updated: {job.api_updated_date || 'N/A'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Historical Offset / Pages</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {Number(job.total_records || 0).toLocaleString('en-IN')}
              </div>
              <div className="stat-meta">
                Last offset: <span className="mono">{job.current_offset ?? 0}</span> · Pages:{' '}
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
              <div className="stat-label">Preserved Local Records</div>
              <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                {Number(jobStatusData?.total_companies_in_db ?? 0).toLocaleString('en-IN')}
              </div>
              <div className="stat-meta">
                Completed: {formatIsoDate(job.completed_at || job.last_successful_batch_at)}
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

          {recentBatches.length > 0 && (
            <div style={{ marginTop: '0.9rem' }}>
              <h3 style={{ margin: '0 0 0.45rem', fontSize: '0.86rem' }}>
                Historical Batch Telemetry (Reference Only — Latest {recentBatches.length})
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
