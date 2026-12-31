import { useRef } from 'react';
import {
  Building2,
  FileSpreadsheet,
  Layers,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
} from 'lucide-react';
import BulkResultsPanel from '../components/BulkResultsPanel';
import EntityDetailsPanel from '../components/EntityDetailsPanel';
import ErrorMessage from '../components/ErrorMessage';
import LoadingSpinner from '../components/LoadingSpinner';
import { MAX_BULK_IDENTIFIERS } from '../utils/formatters';

export default function VerifyPage({ verification }) {
  const inputRef = useRef(null);

  const {
    inputText,
    setInputText,
    detection,
    fieldError,
    setFieldError,
    submissionType,
    loading,
    progress,
    singleResult,
    singleApiError,
    bulkResults,
    bulkSummary,
    submitVerification,
    cancelActive,
    clearAll,
  } = verification;

  const handleSubmit = (event) => {
    event.preventDefault();
    submitVerification(inputRef);
  };

  const handleKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      submitVerification(inputRef);
    }
  };

  const overLimit = detection.total > MAX_BULK_IDENTIFIERS;

  return (
    <div className="verify-page">
      {/* Focused Public Hero */}
      <section className="hero-section hero-section--centered">
        <span className="hero-kicker">
          <ShieldCheck size={14} aria-hidden="true" />
          Indian Entity Verification Platform
        </span>
        <h1 className="hero-title">Company verification, made simple.</h1>
        <p className="hero-subtitle">
          Verify company and LLP registration details quickly and easily using their CIN or LLPIN.
        </p>
      </section>

      {/* Single Universal Verification Input Card */}
      <section className="panel-card verify-card" aria-labelledby="universal-verify-heading">
        <div className="verify-card-head">
          <div>
            <h2 id="universal-verify-heading" className="verify-card-title">
              Verify your company or LLP
            </h2>
            <p className="verify-card-desc">
              Enter a CIN or LLPIN, or paste multiple identifiers to verify them together.
            </p>
          </div>
          <span
            className={`verify-format-badge ${overLimit ? 'verify-format-badge--limit-error' : ''}`}
            aria-live="polite"
          >
            {detection.summaryLabel
              ? detection.summaryLabel
              : `Max ${MAX_BULK_IDENTIFIERS} identifiers per check`}
          </span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="verify-form">
          <label htmlFor="universal-identifier-input" className="sr-only">
            CIN or LLPIN identifier input
          </label>

          <textarea
            ref={inputRef}
            id="universal-identifier-input"
            rows={4}
            spellCheck="false"
            autoComplete="off"
            className={`checker-textarea universal-textarea ${
              fieldError || overLimit ? 'input-has-error' : ''
            }`}
            aria-invalid={Boolean(fieldError || overLimit)}
            aria-describedby={
              fieldError ? 'universal-field-error universal-format-hint' : 'universal-format-hint'
            }
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              if (fieldError) setFieldError(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Enter CIN or LLPIN. For multiple identifiers, paste one per line."
          />

          {fieldError && (
            <div id="universal-field-error" role="alert" className="field-error-box">
              <div className="field-error-title">{fieldError.headline}</div>
              {fieldError.reason && (
                <div className="field-error-detail">{fieldError.reason}</div>
              )}
              {fieldError.remediation && (
                <div className="field-error-hint">{fieldError.remediation}</div>
              )}
            </div>
          )}

          <div id="universal-format-hint" className="verify-helper-bar">
            <span className="verify-hint-text">
              Supports single or mixed CINs &amp; LLPINs separated by new lines, commas, or
              semicolons · Maximum {MAX_BULK_IDENTIFIERS} identifiers per request
            </span>

            <div className="universal-actions">
              {loading && submissionType === 'BULK' ? (
                <button
                  type="button"
                  className="btn btn-danger btn-lg"
                  onClick={cancelActive}
                >
                  <Square size={15} aria-hidden="true" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  className="btn btn-primary btn-lg"
                  disabled={loading}
                >
                  <Search size={16} aria-hidden="true" />
                  {loading ? 'Verifying...' : 'Verify'}
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => clearAll(inputRef)}
                disabled={
                  !inputText &&
                  !fieldError &&
                  !singleResult &&
                  !singleApiError &&
                  bulkResults.length === 0 &&
                  !loading
                }
              >
                <RotateCcw size={15} aria-hidden="true" />
                Clear
              </button>
            </div>
          </div>

          {loading && submissionType === 'BULK' && progress && (
            <div className="bulk-progress-box" role="status" aria-live="polite">
              <div className="bulk-progress-head">
                <span>
                  Verifying {progress.processedUnique} of {progress.totalUnique} unique
                  identifiers...
                </span>
                <strong>{progress.percent}%</strong>
              </div>
              <div className="bulk-progress-track">
                <div
                  className="bulk-progress-fill"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
        </form>
      </section>

      {/* Live Verification Output Area */}
      <section aria-live="polite" className="results-region">
        {loading && submissionType === 'SINGLE' && (
          <LoadingSpinner label="Verifying identifier and retrieving registration details..." />
        )}

        {!loading && submissionType === 'SINGLE' && singleApiError && !singleResult && (
          <div className="panel-card">
            <ErrorMessage message={singleApiError} />
            <div style={{ marginTop: '0.85rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => submitVerification(inputRef)}
              >
                Try Again
              </button>
            </div>
          </div>
        )}

        {!loading && submissionType === 'SINGLE' && singleResult && (
          <EntityDetailsPanel
            item={singleResult}
            onRetry={() => submitVerification(inputRef)}
          />
        )}

        {submissionType === 'BULK' && bulkResults.length > 0 && (
          <BulkResultsPanel results={bulkResults} summary={bulkSummary} />
        )}

        {!loading && !submissionType && !singleResult && bulkResults.length === 0 && (
          <div className="initial-guidance-grid" aria-label="Verification capabilities">
            <div className="guidance-card">
              <div className="guidance-icon">
                <Building2 size={18} aria-hidden="true" />
              </div>
              <h3>Company Identification (CIN)</h3>
              <p>
                Automatically recognized 21-character format with official company master lookup,
                capital details, ROC jurisdiction, and status.
              </p>
            </div>

            <div className="guidance-card">
              <div className="guidance-icon">
                <Layers size={18} aria-hidden="true" />
              </div>
              <h3>LLP Identification (LLPIN)</h3>
              <p>
                Accepts hyphenated or compact 7-character LLPINs (such as{' '}
                <code className="mono">AAA-1234</code>) and checks the indexed{' '}
                <strong>25,259 Tamil Nadu MCA LLP</strong> records.
              </p>
            </div>

            <div className="guidance-card">
              <div className="guidance-icon">
                <FileSpreadsheet size={18} aria-hidden="true" />
              </div>
              <h3>Mixed Batch Verification</h3>
              <p>
                Paste multiple CINs and LLPINs together via newlines, commas, or semicolons to verify
                each identifier independently and export CSV results.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
