import { ClipboardPaste, Play, RotateCcw, Sparkles } from 'lucide-react';
import { MAX_BULK_IDENTIFIERS } from '../utils/formatters';

export default function InputPanel({
  inputText,
  onChangeText,
  parsedCount,
  isLoading,
  onValidate,
  onLoadExamples,
  onClear,
  onClipboardError,
}) {
  const overLimit = parsedCount > MAX_BULK_IDENTIFIERS;

  const handlePaste = async () => {
    if (!navigator.clipboard?.readText) {
      onClipboardError?.('Clipboard read is not available in this browser context. Please paste directly with Ctrl+V.');
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) {
        onChangeText(clipText);
      }
    } catch {
      onClipboardError?.('Clipboard access was denied. Please paste directly into the text area using Ctrl+V.');
    }
  };

  return (
    <section className="panel-card" aria-labelledby="input-panel-heading">
      <div className="panel-header">
        <div>
          <h2 id="input-panel-heading" className="panel-title">
            Enter CINs &amp; LLPINs
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Paste one identifier per line (blank lines are ignored; input order is preserved).
          </p>
        </div>

        <span
          className={`badge ${overLimit ? 'badge--invalid' : 'badge--neutral'}`}
          aria-live="polite"
        >
          {parsedCount} / {MAX_BULK_IDENTIFIERS} identifiers
        </span>
      </div>

      <label htmlFor="identifier-batch-input" className="sr-only">
        CIN and LLPIN identifiers, one per line
      </label>
      <textarea
        id="identifier-batch-input"
        className="identifier-textarea"
        value={inputText}
        onChange={(e) => onChangeText(e.target.value)}
        placeholder={'L17110MH1973PLC019786\nAAA-1234\nU72200KA2010PTC054321'}
        spellCheck={false}
        autoCapitalize="characters"
        disabled={isLoading}
      />

      <div className="input-meta-row">
        <span>Supports mixed CIN &amp; LLPIN batches, spreadsheet column pastes, and case-insensitive input.</span>
        {overLimit && (
          <span style={{ color: 'var(--error-text)', fontWeight: 600 }}>
            Exceeds {MAX_BULK_IDENTIFIERS}-identifier request limit.
          </span>
        )}
      </div>

      <div className="input-actions-row">
        <div className="btn-group">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handlePaste}
            disabled={isLoading}
          >
            <ClipboardPaste size={15} aria-hidden="true" />
            Paste
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onLoadExamples}
            disabled={isLoading}
          >
            <Sparkles size={15} aria-hidden="true" />
            Load Examples
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClear}
            disabled={isLoading || (!inputText && parsedCount === 0)}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Clear
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onValidate}
          disabled={isLoading || overLimit}
        >
          <Play size={15} aria-hidden="true" />
          {isLoading ? 'Validating...' : 'Validate Identifiers'}
        </button>
      </div>
    </section>
  );
}
