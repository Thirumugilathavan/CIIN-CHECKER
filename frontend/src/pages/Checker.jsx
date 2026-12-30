import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import InputPanel from '../components/InputPanel';
import LoadingSpinner from '../components/LoadingSpinner';
import ResultsTable from '../components/ResultsTable';
import Sidebar from '../components/Sidebar';
import Statistics from '../components/Statistics';

export default function Checker({ validation }) {
  const {
    inputText,
    setInputText,
    parsedLines,
    results,
    summary,
    hasSubmitted,
    isLoading,
    error,
    setError,
    health,
    stats,
    refreshSystemStatus,
    submitValidation,
    loadExamples,
    clearAll,
  } = validation;

  return (
    <div>
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.65rem', fontWeight: 700 }}>
          CIN &amp; LLPIN Bulk Checker
        </h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Validate structure, decode CIN segments, and check local PostgreSQL company &amp; LLP records.
        </p>
      </div>

      <div className="checker-layout">
        <div className="checker-main">
          <InputPanel
            inputText={inputText}
            onChangeText={setInputText}
            parsedCount={parsedLines.length}
            isLoading={isLoading}
            onValidate={submitValidation}
            onLoadExamples={loadExamples}
            onClear={clearAll}
            onClipboardError={setError}
          />

          <ErrorMessage message={error} onDismiss={() => setError(null)} />

          {isLoading ? (
            <LoadingSpinner />
          ) : hasSubmitted ? (
            <>
              <Statistics summary={summary} />
              <ResultsTable results={results} />
            </>
          ) : (
            <EmptyState onLoadExamples={loadExamples} />
          )}
        </div>

        <Sidebar health={health} stats={stats} onRefreshStatus={refreshSystemStatus} />
      </div>
    </div>
  );
}
