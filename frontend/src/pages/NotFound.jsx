import { Link } from 'react-router-dom';
import { ArrowLeft, SearchX } from 'lucide-react';

export default function NotFound() {
  return (
    <section className="panel-card empty-state" style={{ maxWidth: '580px', margin: '2rem auto' }}>
      <div className="empty-state-icon">
        <SearchX size={24} aria-hidden="true" />
      </div>
      <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.5rem', color: 'var(--text-primary)' }}>
        404 — Page Not Found
      </h1>
      <p style={{ margin: '0 0 1.25rem', color: 'var(--text-secondary)' }}>
        The page you requested could not be found. Return to the company verification workspace to
        verify a CIN or LLPIN.
      </p>
      <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={15} aria-hidden="true" />
          Back to Verification
        </Link>
        <Link to="/guide" className="btn btn-secondary">
          View Format Guide
        </Link>
      </div>
    </section>
  );
}
