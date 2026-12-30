import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Database,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
} from 'lucide-react';

export default function Home({ health, stats }) {
  const isConnected = health?.status === 'connected';

  return (
    <div>
      <section className="hero-section">
        <div className="hero-eyebrow">
          <ShieldCheck size={14} aria-hidden="true" />
          Indian Corporate Identifier Verification
        </div>
        <h1 className="hero-title">Indian CIN &amp; LLPIN Checker</h1>
        <p className="hero-subtitle">
          Validate Corporate Identification Numbers (CIN) and Limited Liability Partnership
          Identification Numbers (LLPIN), decode CIN structural segments, check locally indexed
          PostgreSQL records, and export audit-ready CSV reports.
        </p>

        <div className="hero-actions">
          <Link to="/checker" className="btn btn-primary">
            Open Bulk Checker
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link to="/about" className="btn btn-secondary">
            View Format Rules &amp; Limitations
          </Link>
        </div>
      </section>

      <section className="feature-grid" aria-label="Core platform capabilities">
        <article className="feature-card">
          <div className="feature-icon">
            <Building2 size={20} aria-hidden="true" />
          </div>
          <h2>21-Character CIN Decoder</h2>
          <p>
            Validates listing indicator, 5-digit NIC code, MCA state/ROC code, incorporation year
            (1850–present), company category, and 6-digit registration number.
          </p>
        </article>

        <article className="feature-card">
          <div className="feature-icon">
            <ShieldCheck size={20} aria-hidden="true" />
          </div>
          <h2>Dedicated LLPIN Validator</h2>
          <p>
            Validates MCA domestic LLPINs (AAA-1234 format) with separator normalization without
            fabricating CIN-style state, year, or listing fields.
          </p>
        </article>

        <article className="feature-card">
          <div className="feature-icon">
            <Layers size={20} aria-hidden="true" />
          </div>
          <h2>Mixed Bulk Validation</h2>
          <p>
            Paste up to 500 CINs and LLPINs together from spreadsheets or text documents, filter
            outcomes, inspect field-level diagnostics, and export clean CSVs.
          </p>
        </article>

        <article className="feature-card">
          <div className="feature-icon">
            <Database size={20} aria-hidden="true" />
          </div>
          <h2>PostgreSQL Dataset Lookup</h2>
          <p>
            Cross-checks structurally valid identifiers against local PostgreSQL tables while
            keeping format validity clearly separate from official registration proof.
          </p>
        </article>
      </section>

      <section className="panel-card" aria-labelledby="home-system-status">
        <div className="panel-header">
          <div>
            <h2 id="home-system-status" className="panel-title">
              Backend &amp; PostgreSQL Connection Status
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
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

        <div className="detail-grid" style={{ marginBottom: 0 }}>
          <div className="detail-field">
            <div className="detail-field-label">Flask REST API</div>
            <div className="detail-field-value">{health?.backend || 'unknown'}</div>
          </div>
          <div className="detail-field">
            <div className="detail-field-label">Indexed Companies / LLPs</div>
            <div className="detail-field-value">
              {stats ? `${stats.total_companies} companies · ${stats.total_llps} LLPs` : 'Unavailable'}
            </div>
          </div>
          <div className="detail-field">
            <div className="detail-field-label">CSV Export</div>
            <div className="detail-field-value">
              <FileSpreadsheet size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} aria-hidden="true" />
              RFC 4180 escaped &amp; formula-safe
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
