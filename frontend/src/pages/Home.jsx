import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Building2,
  Database,
  FileSpreadsheet,
  FolderSync,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { formatIsoDate } from '../utils/formatters';

function DistributionBars({ items, labelKey, emptyText }) {
  if (!Array.isArray(items) || items.length === 0) {
    return <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>{emptyText}</p>;
  }

  const maxCount = Math.max(...items.map((item) => item.count || 0), 1);
  return (
    <div className="dist-list">
      {items.slice(0, 8).map((item, idx) => {
        const label = item[labelKey] || 'Unspecified';
        const pct = Math.max(4, Math.round((item.count / maxCount) * 100));
        return (
          <div key={`${label}-${idx}`}>
            <div className="dist-item-head">
              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{label}</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {item.count.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="dist-bar-track">
              <div className="dist-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Home({ health, stats, onRefreshStatus }) {
  const isConnected = health?.status === 'connected';
  const totalCompanies = stats?.total_companies ?? 0;
  const totalLlps = stats?.total_llps ?? 0;
  const activeCompanies = stats?.active_companies ?? 0;
  const otherCompanies = stats?.inactive_or_other_companies ?? 0;
  const activeLlps = stats?.active_llps ?? 0;
  const otherLlps = stats?.inactive_or_other_llps ?? 0;

  return (
    <div>
      <section className="hero-section">
        <div className="hero-eyebrow">
          <ShieldCheck size={14} aria-hidden="true" />
          Indian Corporate Registry Verification Platform
        </div>
        <h1 className="hero-title">Indian CIN &amp; LLPIN Checker</h1>
        <p className="hero-subtitle">
          Validate Corporate Identification Numbers (CIN) and Limited Liability Partnership
          Identification Numbers (LLPIN), inspect real PostgreSQL-backed company and LLP records,
          run bulk compliance batches, and manage official dataset imports.
        </p>

        <div className="hero-actions">
          <Link to="/checker" className="btn btn-primary">
            Open Bulk Checker
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link to="/directory" className="btn btn-navy">
            <Search size={15} aria-hidden="true" />
            Search Companies &amp; LLPs
          </Link>
          <Link to="/datasets" className="btn btn-secondary">
            <FolderSync size={15} aria-hidden="true" />
            Manage &amp; Import Datasets
          </Link>
        </div>
      </section>

      {/* Real Database Dashboard KPIs */}
      <section style={{ marginBottom: '1.5rem' }} aria-labelledby="db-dashboard-heading">
        <div className="panel-header" style={{ marginBottom: '0.85rem' }}>
          <div>
            <h2 id="db-dashboard-heading" className="panel-title">
              Imported PostgreSQL Dataset Overview
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {stats?.dataset_coverage_note ||
                'Counts reflect records currently imported into local PostgreSQL—not live MCA totals.'}
            </p>
          </div>
          {onRefreshStatus && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRefreshStatus}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh Stats
            </button>
          )}
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">
              <span>Preserved Company Snapshot</span>
              <Building2 size={16} aria-hidden="true" />
            </div>
            <div className="stat-value">
              {stats ? totalCompanies.toLocaleString('en-IN') : '—'}
            </div>
            <div className="stat-meta">Local fallback only · CIN searches use live API</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">
              <span>Imported LLPs</span>
              <Layers size={16} aria-hidden="true" />
            </div>
            <div className="stat-value">
              {stats ? totalLlps.toLocaleString('en-IN') : '—'}
            </div>
            <div className="stat-meta">
              {stats ? `${activeLlps.toLocaleString('en-IN')} active · ${otherLlps.toLocaleString('en-IN')} other` : 'PostgreSQL `llps`'}
            </div>
          </div>

          <div className="stat-card stat-card--valid">
            <div className="stat-label">
              <span>Active Companies</span>
              <Activity size={16} aria-hidden="true" />
            </div>
            <div className="stat-value">
              {stats ? activeCompanies.toLocaleString('en-IN') : '—'}
            </div>
            <div className="stat-meta">
              {stats ? `${otherCompanies.toLocaleString('en-IN')} inactive / other status` : 'Unavailable'}
            </div>
          </div>

          <div className="stat-card stat-card--found">
            <div className="stat-label">
              <span>Latest Import Run</span>
              <Database size={16} aria-hidden="true" />
            </div>
            <div className="stat-value" style={{ fontSize: '1.15rem', paddingTop: '0.25rem' }}>
              {stats?.last_import?.status || (isConnected ? 'No imports yet' : 'DB Offline')}
            </div>
            <div className="stat-meta">
              {stats?.last_import_date ? formatIsoDate(stats.last_import_date) : 'Run import in Datasets tab'}
            </div>
          </div>
        </div>
      </section>

      {/* Distributions from PostgreSQL */}
      <div className="dashboard-split-grid">
        <section className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">State &amp; ROC Breakdown</h2>
            <span className="badge badge--neutral">Imported Dataset</span>
          </div>
          <div style={{ display: 'grid', gap: '1.1rem' }}>
            <div>
              <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Company States
              </h3>
              <DistributionBars
                items={stats?.state_distribution}
                labelKey="state"
                emptyText="No company state records imported yet."
              />
            </div>
            <div>
              <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                LLP ROC Jurisdictions &amp; States
              </h3>
              <DistributionBars
                items={stats?.llp_roc_distribution}
                labelKey="roc"
                emptyText="No LLP ROC records imported yet."
              />
            </div>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">Status &amp; Category Breakdown</h2>
            <span className="badge badge--neutral">Imported Dataset</span>
          </div>
          <div style={{ display: 'grid', gap: '1.1rem' }}>
            <div>
              <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                LLP Registration Statuses
              </h3>
              <DistributionBars
                items={stats?.llp_status_distribution}
                labelKey="status"
                emptyText="No LLP status records imported yet."
              />
            </div>
            <div>
              <h3 style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Company Categories
              </h3>
              <DistributionBars
                items={stats?.company_categories}
                labelKey="category"
                emptyText="No company category records available yet."
              />
            </div>
          </div>
        </section>
      </div>

      {/* Recent Imports & System Status */}
      <div className="dashboard-split-grid">
        <section className="panel-card">
          <div className="panel-header">
            <h2 className="panel-title">Recent Dataset Import Activity</h2>
            <Link to="/datasets" className="btn btn-secondary btn-sm">
              Manage Imports
            </Link>
          </div>

          {!stats?.recent_imports?.length ? (
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              No dataset imports recorded yet. Visit the Datasets page to run a controlled import.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="results-table" style={{ minWidth: '480px' }}>
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Inserted / Updated</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recent_imports.slice(0, 5).map((imp) => (
                    <tr key={imp.id}>
                      <td>{imp.dataset_name}</td>
                      <td>
                        <span className="badge badge--type">{imp.import_type || 'API'}</span>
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
                      <td className="mono">
                        +{imp.inserted_records.toLocaleString('en-IN')} / ~
                        {imp.updated_records.toLocaleString('en-IN')}
                      </td>
                      <td>{formatIsoDate(imp.imported_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel-card" aria-labelledby="home-system-status">
          <div className="panel-header">
            <div>
              <h2 id="home-system-status" className="panel-title">
                Backend &amp; PostgreSQL Health
              </h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {health?.message || 'Inspecting backend service health...'}
              </p>
            </div>
            <span
              className={`badge ${
                isConnected
                  ? 'badge--valid'
                  : health?.status === 'checking'
                    ? 'badge--neutral'
                    : 'badge--invalid'
              }`}
            >
              {isConnected
                ? 'PostgreSQL Connected'
                : health?.status === 'checking'
                  ? 'Checking...'
                  : 'PostgreSQL Unavailable'}
            </span>
          </div>

          <div className="kv-list">
            <div className="kv-item">
              <span className="kv-label">Flask REST API</span>
              <span className="kv-val">{health?.backend || 'unknown'}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Connected Database</span>
              <span className="kv-val mono">{health?.database_name || '—'}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">data.gov.in API Key</span>
              <span className="kv-val">
                {health?.api_readiness?.data_gov_configured ? 'Configured (server-side)' : 'Not set'}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Admin Import Guard</span>
              <span className="kv-val">{health?.api_readiness?.auth_mode || '—'}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">CSV Export</span>
              <span className="kv-val">
                <FileSpreadsheet
                  size={13}
                  style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }}
                  aria-hidden="true"
                />
                Formula-safe RFC 4180
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
