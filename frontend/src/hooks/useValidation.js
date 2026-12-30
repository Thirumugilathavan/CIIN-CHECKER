import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkBackend, getStatistics, validateIdentifiers } from '../services/api';
import {
  annotateDuplicates,
  EXAMPLE_IDENTIFIERS,
  MAX_BULK_IDENTIFIERS,
  parseIdentifierLines,
} from '../utils/formatters';

export function useValidation() {
  const [inputText, setInputText] = useState('');
  const [results, setResults] = useState([]);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const [health, setHealth] = useState({
    status: 'checking',
    backend: 'unknown',
    database: 'unknown',
    message: 'Checking backend and PostgreSQL connectivity...',
  });
  const [stats, setStats] = useState(null);

  const inFlightRef = useRef(false);

  const parsedLines = useMemo(() => parseIdentifierLines(inputText), [inputText]);

  const summary = useMemo(() => {
    const total = results.length;
    const validFormat = results.filter((item) => item.format_valid).length;
    const invalidFormat = total - validFormat;
    const foundInDatabase = results.filter((item) => item.database_status === 'FOUND').length;
    const notFoundInDatabase = results.filter((item) => item.database_status === 'NOT_FOUND').length;
    const cinCount = results.filter((item) => item.identifier_type === 'CIN').length;
    const llpinCount = results.filter((item) => item.identifier_type === 'LLPIN').length;
    const warningCount = results.filter(
      (item) => Array.isArray(item.warnings) && item.warnings.length > 0
    ).length;

    return {
      total,
      validFormat,
      invalidFormat,
      foundInDatabase,
      notFoundInDatabase,
      cinCount,
      llpinCount,
      warningCount,
    };
  }, [results]);

  const refreshSystemStatus = useCallback(async () => {
    try {
      const healthData = await checkBackend();
      setHealth({
        status: healthData.status === 'success' ? 'connected' : 'disconnected',
        backend: healthData.backend || 'running',
        database: healthData.database || 'disconnected',
        message:
          healthData.message ||
          (healthData.database === 'connected'
            ? 'Flask API and PostgreSQL connected'
            : 'Flask API running; PostgreSQL unavailable'),
      });

      if (healthData.database === 'connected') {
        const statsData = await getStatistics();
        setStats(statsData);
      } else {
        setStats(null);
      }
    } catch (err) {
      setHealth({
        status: 'disconnected',
        backend: 'unreachable',
        database: 'disconnected',
        message: err.message || 'Backend API is unreachable.',
      });
      setStats(null);
    }
  }, []);

  useEffect(() => {
    refreshSystemStatus();
  }, [refreshSystemStatus]);

  const submitValidation = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }

    if (parsedLines.length === 0) {
      setError('Enter at least one CIN or LLPIN (one identifier per line) before validating.');
      return;
    }

    if (parsedLines.length > MAX_BULK_IDENTIFIERS) {
      setError(
        `You entered ${parsedLines.length} identifiers. The maximum supported per batch is ${MAX_BULK_IDENTIFIERS}.`
      );
      return;
    }

    inFlightRef.current = true;
    setIsLoading(true);
    setError(null);

    try {
      const data = await validateIdentifiers(parsedLines);
      const annotated = annotateDuplicates(data.results || []);
      setResults(annotated);
      setHasSubmitted(true);
    } catch (err) {
      setError(err.message || 'Validation request failed.');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }, [parsedLines]);

  const loadExamples = useCallback(() => {
    setInputText(EXAMPLE_IDENTIFIERS);
    setError(null);
  }, []);

  const clearAll = useCallback(() => {
    setInputText('');
    setResults([]);
    setHasSubmitted(false);
    setError(null);
  }, []);

  return {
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
  };
}
