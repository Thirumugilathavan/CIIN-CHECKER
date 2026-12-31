import { useEffect, useRef } from 'react';
import {
  Building2,
  ClipboardPaste,
  FileSpreadsheet,
  Info,
  Layers,
  ListChecks,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import BulkResultsPanel from '../components/BulkResultsPanel';
import EntityDetailsPanel from '../components/EntityDetailsPanel';
import ErrorMessage from '../components/ErrorMessage';
import LoadingSpinner from '../components/LoadingSpinner';
import { MAX_BULK_IDENTIFIERS } from '../utils/formatters';

export default function VerifyPage({ verification, forcedMode = null }) {
  const singleInputRef = useRef(null);
  const bulkTextareaRef = useRef(null);

  const {
    activeMode,
    switchMode,
    singleInput,
    setSingleInput,
    singleFieldError,
    setSingleFieldError,
    singleResult,
    singleApiError,
    singleLoading,
    submitSingle,
    clearSingle,
    bulkText,
    setBulkText,
    parsedBulkTokens,
    bulkFieldError,
    setBulkFieldError,
    bulkNotice,
    bulkResults,
    bulkSummary,
    bulkProgress,
    bulkLoading,
    hasSubmittedBulk,
    runBulkVerification,
    cancelBulkVerification,
    loadBulkExamples,
    clearBulk,
  } = verification;

  useEffect(() => {
    if (forcedMode && forcedMode !== activeMode) {
      switchMode(forcedMode);
    }
  }, [activeMode, forcedMode, switchMode]);

  const handleSingleSubmit = (event) => {
    event.preventDefault();
    submitSingle(singleInputRef);
  };

  const handleBulkSubmit = (event) => {
    event.preventDefault();
    runBulkVerification(null, bulkTextareaRef);
  };

  const handlePasteBulk = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        setBulkFieldError('Clipboard read is unavailable in this browser. Please paste directly using Ctrl+V / Cmd+V.');
        bulkTextareaRef.current?.focus();
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        setBulkText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${text}` : text));
        setBulkFieldError(null);
      }
    } catch {
      setBulkFieldError('Unable to access clipboard automatically. Please paste directly into the box below.');
      bulkTextareaRef.current?.focus();
    }
  };

  const handleExampleFill = (value) => {
    setSingleInput(value);
    setSingleFieldError(null);
    singleInputRef.current?.focus();
  };

  const isSingleMode = activeMode === 'CIN' || activeMode === 'LLPIN';

  return (
    <div className="verify-page">
      {/* Clean Hero Header */}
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

      {/* Main Verification Card */}
      <section className="panel-card verify-card" aria-label="Verification workspace">
        {/* Verification Mode Segmented Selector */}
        <div className="mode-tabs" role="tablist" aria-label="Verification mode">
          <button
            type="button"
            role="tab"
            id="tab-cin"
            aria-selected={activeMode === 'CIN'}
            className={`mode-tab ${activeMode === 'CIN' ? 'mode-tab--active' : ''}`}
            onClick={() => switchMode('CIN')}
          >
            <Building2 size={16} aria-hidden="true" />
            <span>Company Verification (CIN)</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-llpin"
            aria-selected={activeMode === 'LLPIN'}
            className={`mode-tab ${activeMode === 'LLPIN' ? 'mode-tab--active' : ''}`}
            onClick={() => switchMode('LLPIN')}
          >
            <Layers size={16} aria-hidden="true" />
            <span>LLP Verification (LLPIN)</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-bulk"
            aria-selected={activeMode === 'BULK'}
            className={`mode-tab ${activeMode === 'BULK' ? 'mode-tab--active' : ''}`}
            onClick={() => switchMode('BULK')}
          >
            <ListChecks size={16} aria-hidden="true" />
            <span>Bulk Verify</span>
          </button>
        </div>

        {/* Mode 1 & 2: Single CIN / LLPIN Verification */}
        {isSingleMode && (
          <form onSubmit={handleSingleSubmit} noValidate className="verify-form">
            <div className="verify-field-header">
              <label htmlFor="single-identifier-input" className="verify-label">
                {activeMode === 'CIN'
                  ? 'Corporate Identification Number (CIN)'
                  : 'LLP Identification Number (LLPIN)'}
              </label>
              <span className="verify-format-badge mono">
                {activeMode === 'CIN' ? '21 characters' : 'AAA-1234 format'}
              </span>
            </div>

            <div className="single-input-row">
              <div className="single-input-wrap">
                <input
                  ref={singleInputRef}
                  id="single-identifier-input"
                  type="text"
                  autoComplete="off"
                  spellCheck="false"
                  className={`single-input mono ${singleFieldError ? 'input-has-error' : ''}`}
                  aria-invalid={Boolean(singleFieldError)}
                  aria-describedby={
                    singleFieldError ? 'single-field-error single-format-hint' : 'single-format-hint'
                  }
                  value={singleInput}
                  onChange={(e) => {
                    setSingleInput(e.target.value);
                    if (singleFieldError) setSingleFieldError(null);
                  }}
                  placeholder={
                    activeMode === 'CIN'
                      ? 'Enter 21-character CIN (e.g., L17110MH1973PLC019786)'
                      : 'Enter LLPIN (e.g., AAA-1234 or AAY-4691)'
                  }
                />
              </div>

              <div className="single-cta-group">
                <button
                  type="submit"
                  className="btn btn-primary btn-lg"
                  disabled={singleLoading}
                >
                  <Search size={16} aria-hidden="true" />
                  {singleLoading
                    ? 'Verifying...'
                    : activeMode === 'CIN'
                      ? 'Verify Company'
                      : 'Verify LLP'}
                </button>
                {(singleInput || singleResult || singleFieldError || singleApiError) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={clearSingle}
                    disabled={singleLoading}
                    aria-label="Clear input"
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span className="hide-xs">Clear</span>
                  </button>
                )}
              </div>
            </div>

            {singleFieldError && (
              <div id="single-field-error" role="alert" className="field-error-box">
                <div className="field-error-title">{singleFieldError.headline}</div>
                {singleFieldError.reason && (
                  <div className="field-error-detail">{singleFieldError.reason}</div>
                )}
                {singleFieldError.remediation && (
                  <div className="field-error-hint">{singleFieldError.remediation}</div>
                )}
              </div>
            )}

            <div id="single-format-hint" className="verify-helper-bar">
              <span>
                {activeMode === 'CIN'
                  ? 'Example format: L17110MH1973PLC019786. Tip: paste comma or newline-separated IDs to run a bulk check.'
                  : 'Format: 3 letters followed by 4 digits, with or without a hyphen (e.g., AAA-1234).'}
              </span>

              <div className="sample-pills">
                <span className="sample-pills-label">Try sample:</span>
                {activeMode === 'CIN' ? (
                  <>
                    <button
                      type="button"
                      className="sample-pill mono"
                      onClick={() => handleExampleFill('L17110MH1973PLC019786')}
                    >
                      L17110MH1973PLC019786
                    </button>
                    <button
                      type="button"
                      className="sample-pill mono"
                      onClick={() => handleExampleFill('L22210MH1995PLC084781')}
                    >
                      L22210MH1995PLC084781
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="sample-pill mono"
                    onClick={() => handleExampleFill('AAY-4691')}
                  >
                    AAY-4691
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* Mode 3: Bulk Multi-Identifier Verification */}
        {activeMode === 'BULK' && (
          <form onSubmit={handleBulkSubmit} noValidate className="verify-form">
            <div className="verify-field-header">
              <label htmlFor="bulk-identifiers-textarea" className="verify-label">
                Multiple CINs or LLPINs
              </label>
              <span className="verify-format-badge">
                {parsedBulkTokens.length} {parsedBulkTokens.length === 1 ? 'identifier' : 'identifiers'} detected · Max {MAX_BULK_IDENTIFIERS}
              </span>
            </div>

            <div className="bulk-toolbar">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePasteBulk}
                disabled={bulkLoading}
              >
                <ClipboardPaste size={14} aria-hidden="true" />
                Paste from Clipboard
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadBulkExamples}
                disabled={bulkLoading}
              >
                <Sparkles size={14} aria-hidden="true" />
                Load Sample List
              </button>
              {(bulkText || hasSubmittedBulk) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={clearBulk}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>

            <textarea
              ref={bulkTextareaRef}
              id="bulk-identifiers-textarea"
              rows={6}
              spellCheck="false"
              className={`checker-textarea ${bulkFieldError ? 'input-has-error' : ''}`}
              aria-invalid={Boolean(bulkFieldError)}
              aria-describedby={bulkFieldError ? 'bulk-field-error bulk-format-hint' : 'bulk-format-hint'}
              value={bulkText}
              onChange={(e) => {
                setBulkText(e.target.value);
                if (bulkFieldError) setBulkFieldError(null);
              }}
              placeholder={
                'Paste CINs and LLPINs separated by new lines, commas, semicolons, or Excel columns.\nL17110MH1973PLC019786\nL22210MH1995PLC084781\nAAY-4691'
              }
            />

            {bulkFieldError && (
              <div id="bulk-field-error" role="alert" className="field-error-box">
                <div className="field-error-title">{bulkFieldError}</div>
              </div>
            )}

            <div id="bulk-format-hint" className="verify-helper-bar">
              <span>
                Duplicate inputs are grouped cleanly to reduce lookups while keeping every submitted row in your results.
              </span>

              <div className="btn-group">
                {bulkLoading ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-lg"
                    onClick={cancelBulkVerification}
                  >
                    <Square size={15} aria-hidden="true" />
                    Stop Verification
                  </button>
                ) : (
                  <button type="submit" className="btn btn-primary btn-lg">
                    <Search size={16} aria-hidden="true" />
                    Verify Identifiers
                  </button>
                )}
              </div>
            </div>

            {bulkLoading && bulkProgress && (
              <div className="bulk-progress-box" role="status" aria-live="polite">
                <div className="bulk-progress-head">
                  <span>
                    Verifying batch ({bulkProgress.processedUnique} of {bulkProgress.totalUnique} unique identifiers)...
                  </span>
                  <strong>{bulkProgress.percent}%</strong>
                </div>
                <div className="bulk-progress-track">
                  <div
                    className="bulk-progress-fill"
                    style={{ width: `${bulkProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Single Mode Results & States */}
      {isSingleMode && (
        <section aria-live="polite" className="results-region">
          {singleLoading && (
            <LoadingSpinner
              label={
                activeMode === 'CIN'
                  ? 'Searching the official data.gov.in API for company details...'
                  : 'Looking up LLP registration details...'
              }
            />
          )}

          {!singleLoading && singleApiError && !singleResult && (
            <div className="panel-card">
              <ErrorMessage message={singleApiError} />
              <div style={{ marginTop: '0.85rem' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => submitSingle(singleInputRef)}
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {!singleLoading && singleResult && (
            <EntityDetailsPanel
              item={singleResult}
              onRetry={() => submitSingle(singleInputRef)}
            />
          )}

          {!singleLoading && !singleResult && !singleApiError && (
            <div className="initial-guidance-grid" aria-label="Verification capabilities">
              <div className="guidance-card">
                <div className="guidance-icon">
                  <Building2 size={18} aria-hidden="true" />
                </div>
                <h3>Company Verification</h3>
                <p>
                  Enter any 21-character CIN to check format accuracy, decode registration attributes,
                  and fetch official company master records.
                </p>
              </div>

              <div className="guidance-card">
                <div className="guidance-icon">
                  <Layers size={18} aria-hidden="true" />
                </div>
                <h3>LLP Verification</h3>
                <p>
                  Enter a 7-character LLPIN (with or without hyphen) to validate structure and retrieve
                  available LLP registration details.
                </p>
              </div>

              <div className="guidance-card">
                <div className="guidance-icon">
                  <FileSpreadsheet size={18} aria-hidden="true" />
                </div>
                <h3>Bulk Checks &amp; Export</h3>
                <p>
                  Verify mixed lists of CINs and LLPINs pasted from Excel or documents, view clear
                  status breakdowns, and export results to CSV.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Bulk Mode Results & Empty State */}
      {activeMode === 'BULK' && (
        <section aria-live="polite" className="results-region">
          {hasSubmittedBulk && bulkResults.length > 0 && (
            <BulkResultsPanel
              results={bulkResults}
              summary={bulkSummary}
              notice={bulkNotice}
            />
          )}

          {!hasSubmittedBulk && !bulkLoading && (
            <div className="panel-card empty-state">
              <div className="empty-state-icon">
                <ListChecks size={22} aria-hidden="true" />
              </div>
              <h2 className="empty-state-title">Ready for Bulk Verification</h2>
              <p className="empty-state-desc">
                Paste multiple CINs or LLPINs above to verify them together. Invalid inputs are caught
                immediately without blocking valid company or LLP lookups in your batch.
              </p>
              <div className="empty-state-note">
                <Info size={14} aria-hidden="true" />
                <span>
                  Supports up to {MAX_BULK_IDENTIFIERS} identifiers per submission.
                </span>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
