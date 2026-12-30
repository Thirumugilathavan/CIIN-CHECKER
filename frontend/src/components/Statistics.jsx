import { AlertCircle, CheckCircle2, Database, Layers } from 'lucide-react';

export default function Statistics({ summary }) {
  return (
    <section aria-label="Validation summary statistics" className="stats-grid">
      <div className="stat-card">
        <div className="stat-label">
          <span>Total Submitted</span>
          <Layers size={16} aria-hidden="true" />
        </div>
        <div className="stat-value">{summary.total}</div>
        <div className="stat-meta">
          {summary.cinCount} CIN · {summary.llpinCount} LLPIN
        </div>
      </div>

      <div className="stat-card stat-card--valid">
        <div className="stat-label">
          <span>Valid Formats</span>
          <CheckCircle2 size={16} aria-hidden="true" />
        </div>
        <div className="stat-value">{summary.validFormat}</div>
        <div className="stat-meta">
          {summary.warningCount > 0
            ? `${summary.warningCount} with notes/warnings`
            : 'Passed structural checks'}
        </div>
      </div>

      <div className="stat-card stat-card--invalid">
        <div className="stat-label">
          <span>Invalid / Unknown</span>
          <AlertCircle size={16} aria-hidden="true" />
        </div>
        <div className="stat-value">{summary.invalidFormat}</div>
        <div className="stat-meta">Failed syntax or unrecognized</div>
      </div>

      <div className="stat-card stat-card--found">
        <div className="stat-label">
          <span>DB Records Found</span>
          <Database size={16} aria-hidden="true" />
        </div>
        <div className="stat-value">{summary.foundInDatabase}</div>
        <div className="stat-meta">{summary.notFoundInDatabase} not in local dataset</div>
      </div>
    </section>
  );
}
