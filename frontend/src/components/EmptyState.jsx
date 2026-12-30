import { FileSearch, Sparkles } from 'lucide-react';

export default function EmptyState({ onLoadExamples }) {
  return (
    <div className="panel-card empty-state">
      <div className="empty-state-icon">
        <FileSearch size={24} aria-hidden="true" />
      </div>
      <h2 style={{ margin: '0 0 0.45rem', fontSize: '1.1rem', color: 'var(--text-primary)' }}>
        Ready to validate CINs and LLPINs
      </h2>
      <p style={{ margin: '0 auto 1.15rem', maxWidth: '52ch', fontSize: '0.92rem' }}>
        Paste up to 500 Indian Corporate Identification Numbers (CIN) or Limited Liability Partnership
        Identification Numbers (LLPIN), one per line, then run structural decoding and local
        PostgreSQL lookup.
      </p>
      {onLoadExamples && (
        <button type="button" className="btn btn-secondary" onClick={onLoadExamples}>
          <Sparkles size={15} aria-hidden="true" />
          Load Sample Mixed Batch
        </button>
      )}
    </div>
  );
}
