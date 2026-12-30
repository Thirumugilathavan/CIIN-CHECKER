import { Database, Info, RefreshCw, ShieldAlert } from 'lucide-react';
import { formatIsoDate } from '../utils/formatters';

export default function Sidebar({ health, stats, onRefreshStatus }) {
  return (
    <aside className="sidebar-stack" aria-label="System status and identifier format guide">
      <section className="sidebar-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
          <h3 style={{ margin: 0 }}>
            <Database size={16} aria-hidden="true" />
            Database &amp; API Status
          </h3>
          {onRefreshStatus && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onRefreshStatus}
              title="Refresh connection status"
              aria-label="Refresh connection status"
            >
              <RefreshCw size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="kv-list">
          <div className="kv-item">
            <span className="kv-label">Flask Backend</span>
            <span className="kv-val">{health?.backend || 'unknown'}</span>
          </div>
          <div className="kv-item">
            <span className="kv-label">PostgreSQL</span>
            <span className="kv-val">{health?.database || 'unknown'}</span>
          </div>
          <div className="kv-item">
            <span className="kv-label">Companies Indexed</span>
            <span className="kv-val">{stats ? stats.total_companies : '—'}</span>
          </div>
          <div className="kv-item">
            <span className="kv-label">LLPs Indexed</span>
            <span className="kv-val">{stats ? stats.total_llps : '—'}</span>
          </div>
          <div className="kv-item">
            <span className="kv-label">Last Import</span>
            <span className="kv-val">
              {stats?.last_import_date ? formatIsoDate(stats.last_import_date) : 'None yet'}
            </span>
          </div>
        </div>
      </section>

      <section className="sidebar-card">
        <h3>
          <Info size={16} aria-hidden="true" />
          Supported Formats
        </h3>
        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', display: 'grid', gap: '0.75rem' }}>
          <div>
            <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: '0.2rem' }}>
              CIN (21 Characters)
            </strong>
            <code className="mono" style={{ fontSize: '0.8rem', color: 'var(--brand-accent)' }}>
              L17110MH1973PLC019786
            </code>
            <p style={{ margin: '0.3rem 0 0' }}>
              [L/U] + [5-digit NIC] + [2-letter State] + [4-digit Year] + [3-letter Type] + [6-digit Reg No.]
            </p>
          </div>
          <div>
            <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: '0.2rem' }}>
              LLPIN (MCA Domestic Format)
            </strong>
            <code className="mono" style={{ fontSize: '0.8rem', color: 'var(--brand-accent)' }}>
              AAA-1234
            </code>
            <p style={{ margin: '0.3rem 0 0' }}>
              3 alphabetic letters + hyphen + 4 numeric digits. Sequential only; does not encode state or year.
            </p>
          </div>
        </div>
      </section>

      <section className="sidebar-card">
        <h3>
          <ShieldAlert size={16} aria-hidden="true" />
          Verification Boundary
        </h3>
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Format validity proves syntactic compliance only—not active legal registration or live
          stock-exchange listing. Database matches reflect only datasets imported into local PostgreSQL.
        </p>
      </section>
    </aside>
  );
}
