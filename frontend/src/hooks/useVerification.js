import { useCallback, useMemo, useRef, useState } from 'react';
import {
  verifyBulkIdentifiers,
  verifyCinLive,
  verifyLlpin,
} from '../services/api';
import {
  annotateDuplicates,
  EXAMPLE_IDENTIFIERS,
  MAX_BULK_IDENTIFIERS,
} from '../utils/formatters';
import {
  parseSmartIdentifiers,
  validateAnyIdentifierLocal,
  validateCinLocal,
  validateLlpinLocal,
} from '../utils/validators';

const CIN_CHUNK_SIZE = 5;
const LLPIN_CHUNK_SIZE = 50;

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export function useVerification(initialMode = 'CIN') {
  const [activeMode, setActiveMode] = useState(initialMode);

  // Single Verification State
  const [singleInput, setSingleInput] = useState('');
  const [singleFieldError, setSingleFieldError] = useState(null);
  const [singleResult, setSingleResult] = useState(null);
  const [singleApiError, setSingleApiError] = useState(null);
  const [singleLoading, setSingleLoading] = useState(false);

  // Bulk Verification State
  const [bulkText, setBulkText] = useState('');
  const [bulkFieldError, setBulkFieldError] = useState(null);
  const [bulkNotice, setBulkNotice] = useState(null);
  const [bulkResults, setBulkResults] = useState([]);
  const [hasSubmittedBulk, setHasSubmittedBulk] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(null);

  const singleAbortRef = useRef(null);
  const bulkAbortRef = useRef(null);

  const parsedBulkTokens = useMemo(() => parseSmartIdentifiers(bulkText), [bulkText]);

  const bulkSummary = useMemo(() => {
    const total = bulkResults.length;
    const verified = bulkResults.filter((item) => item.database_status === 'FOUND').length;
    const fallbackCount = bulkResults.filter(
      (item) => item.database_status === 'FOUND' && (item.is_fallback || item.lookup_source === 'LOCAL_FALLBACK')
    ).length;
    const invalid = bulkResults.filter((item) => !item.format_valid).length;
    const failed = bulkResults.filter(
      (item) => item.format_valid && item.database_status === 'API_ERROR'
    ).length;
    const notFound = bulkResults.filter(
      (item) => item.format_valid && item.database_status === 'NOT_FOUND'
    ).length;

    const uniqueKeys = new Set(
      bulkResults.map((r) => r.normalized_identifier || String(r.original_input || '').trim().toUpperCase())
    );
    const duplicateRows = Math.max(0, total - uniqueKeys.size);

    return {
      total,
      verified,
      fallbackCount,
      invalid,
      notFound,
      failed,
      duplicateRows,
    };
  }, [bulkResults]);

  const cancelSingleRequest = useCallback(() => {
    if (singleAbortRef.current) {
      singleAbortRef.current.abort();
      singleAbortRef.current = null;
    }
  }, []);

  const cancelBulkVerification = useCallback(() => {
    if (bulkAbortRef.current) {
      bulkAbortRef.current.abort();
      bulkAbortRef.current = null;
    }
    setBulkLoading(false);
  }, []);

  const switchMode = useCallback(
    (nextMode) => {
      if (nextMode === activeMode) return;
      cancelSingleRequest();
      setActiveMode(nextMode);
      setSingleFieldError(null);
      setSingleApiError(null);
      setBulkFieldError(null);
      if (nextMode !== 'BULK') {
        setBulkNotice(null);
      }
      if (nextMode === 'CIN' || nextMode === 'LLPIN') {
        setSingleResult(null);
      }
    },
    [activeMode, cancelSingleRequest]
  );

  const runBulkVerification = useCallback(
    async (explicitTokens = null, textareaRef = null) => {
      const tokens = explicitTokens ?? parsedBulkTokens;

      if (tokens.length === 0) {
        setBulkFieldError('Please enter at least one CIN or LLPIN to continue.');
        textareaRef?.current?.focus();
        return;
      }

      if (tokens.length > MAX_BULK_IDENTIFIERS) {
        setBulkFieldError(
          `Your submission contains ${tokens.length} identifiers, exceeding the batch limit of ${MAX_BULK_IDENTIFIERS}. Please split your input into smaller batches and try again.`
        );
        textareaRef?.current?.focus();
        return;
      }

      cancelBulkVerification();
      const controller = new AbortController();
      bulkAbortRef.current = controller;

      setBulkFieldError(null);
      setBulkLoading(true);
      setHasSubmittedBulk(true);

      // Step 1: Validate every identifier locally and deduplicate unique valid lookups
      const localValidated = tokens.map((token) => validateAnyIdentifierLocal(token));
      const uniqueCins = [];
      const uniqueLlpins = [];
      const seenCins = new Set();
      const seenLlpins = new Set();

      for (const item of localValidated) {
        if (!item.format_valid) continue;
        if (item.identifier_type === 'CIN' && !seenCins.has(item.normalized_identifier)) {
          seenCins.add(item.normalized_identifier);
          uniqueCins.push(item.normalized_identifier);
        } else if (item.identifier_type === 'LLPIN' && !seenLlpins.has(item.normalized_identifier)) {
          seenLlpins.add(item.normalized_identifier);
          uniqueLlpins.push(item.normalized_identifier);
        }
      }

      const cinChunks = chunkArray(uniqueCins, CIN_CHUNK_SIZE);
      const llpinChunks = chunkArray(uniqueLlpins, LLPIN_CHUNK_SIZE);
      const allChunks = [...llpinChunks, ...cinChunks];
      const totalUnique = uniqueCins.length + uniqueLlpins.length;

      // Map of normalized identifier -> server result
      const serverResultsByKey = new Map();

      const buildCurrentRows = () =>
        annotateDuplicates(
          localValidated.map((localItem) => {
            if (!localItem.format_valid) {
              return {
                ...localItem,
                database_status: 'NOT_CHECKED',
                lookup_source: 'NONE',
                message: localItem.errors?.[0]?.reason || 'Invalid identifier format.',
                record: null,
              };
            }
            const resolved = serverResultsByKey.get(localItem.normalized_identifier);
            if (resolved) {
              return {
                ...resolved,
                original_input: localItem.original_input,
              };
            }
            return {
              ...localItem,
              database_status: 'PENDING',
              lookup_source: 'PENDING',
              message: 'Verifying...',
              record: null,
            };
          })
        );

      if (allChunks.length === 0) {
        setBulkResults(buildCurrentRows());
        setBulkProgress(null);
        setBulkLoading(false);
        return;
      }

      let completedChunks = 0;
      let processedUnique = 0;
      setBulkProgress({
        completedChunks: 0,
        totalChunks: allChunks.length,
        processedUnique: 0,
        totalUnique,
        percent: 0,
      });
      setBulkResults(buildCurrentRows());

      try {
        for (const chunk of allChunks) {
          if (controller.signal.aborted) {
            return;
          }

          try {
            const response = await verifyBulkIdentifiers(chunk, { signal: controller.signal });
            for (const item of response.results || []) {
              const key = item.normalized_identifier || String(item.original_input || '').trim().toUpperCase();
              serverResultsByKey.set(key, item);
            }
          } catch (err) {
            if (err.cancelled) {
              return;
            }
            for (const key of chunk) {
              const localFallbackItem =
                localValidated.find((x) => x.normalized_identifier === key) || {};
              serverResultsByKey.set(key, {
                ...localFallbackItem,
                database_status: 'API_ERROR',
                lookup_source: 'API_ERROR',
                error_type: err.code || 'SERVICE_UNAVAILABLE',
                message: err.message || "We couldn't retrieve this information right now. Please try again shortly.",
                record: null,
              });
            }
          }

          completedChunks += 1;
          processedUnique += chunk.length;
          setBulkProgress({
            completedChunks,
            totalChunks: allChunks.length,
            processedUnique,
            totalUnique,
            percent: Math.round((processedUnique / Math.max(1, totalUnique)) * 100),
          });
          setBulkResults(buildCurrentRows());
        }
      } finally {
        if (bulkAbortRef.current === controller) {
          bulkAbortRef.current = null;
          setBulkLoading(false);
        }
      }
    },
    [cancelBulkVerification, parsedBulkTokens]
  );

  const submitSingle = useCallback(
    async (inputRef = null) => {
      const trimmed = singleInput.trim();
      if (!trimmed) {
        setSingleResult(null);
        setSingleApiError(null);
        setSingleFieldError({
          headline:
            activeMode === 'CIN'
              ? 'Please enter a CIN to continue.'
              : 'Please enter an LLPIN to continue.',
          reason:
            activeMode === 'CIN'
              ? 'Enter a 21-character Corporate Identification Number (e.g., L17110MH1973PLC019786).'
              : 'Enter a domestic LLP Identification Number (e.g., AAA-1234).',
        });
        inputRef?.current?.focus();
        return;
      }

      // Smart multi-identifier detection: switch smoothly to bulk mode if multiple inputs pasted!
      const tokens = parseSmartIdentifiers(singleInput);
      if (tokens.length > 1) {
        const joined = tokens.join('\n');
        setBulkText(joined);
        setActiveMode('BULK');
        setSingleFieldError(null);
        setSingleApiError(null);
        setBulkNotice(
          `Detected ${tokens.length} identifiers in your input — verifying each identifier separately.`
        );
        await runBulkVerification(tokens);
        return;
      }

      const candidate = tokens[0] || trimmed;
      const localCheck =
        activeMode === 'CIN' ? validateCinLocal(candidate) : validateLlpinLocal(candidate);

      if (!localCheck.format_valid) {
        setSingleResult(null);
        setSingleApiError(null);
        setSingleFieldError({
          headline: localCheck.headlineError,
          reason: localCheck.errors?.[0]?.reason,
          remediation: localCheck.errors?.[0]?.remediation,
        });
        inputRef?.current?.focus();
        return;
      }

      cancelSingleRequest();
      const controller = new AbortController();
      singleAbortRef.current = controller;

      setSingleFieldError(null);
      setSingleApiError(null);
      setSingleResult(null);
      setSingleLoading(true);

      try {
        const data =
          activeMode === 'CIN'
            ? await verifyCinLive(localCheck.normalized_identifier, { signal: controller.signal })
            : await verifyLlpin(localCheck.normalized_identifier, { signal: controller.signal });
        setSingleResult(data);
      } catch (err) {
        if (err.cancelled) {
          return;
        }
        if (err.payload && typeof err.payload === 'object' && 'validation_status' in err.payload) {
          setSingleResult(err.payload);
          if (err.status >= 500 || err.status === 429 || err.payload.database_status === 'API_ERROR') {
            setSingleApiError(
              err.payload.message ||
                err.message ||
                "We couldn't retrieve the company information right now. Please try again shortly."
            );
          }
        } else {
          setSingleApiError(
            err.message || "We couldn't retrieve the company information right now. Please try again shortly."
          );
        }
      } finally {
        if (singleAbortRef.current === controller) {
          singleAbortRef.current = null;
          setSingleLoading(false);
        }
      }
    },
    [activeMode, cancelSingleRequest, runBulkVerification, singleInput]
  );

  const loadBulkExamples = useCallback(() => {
    setBulkText(EXAMPLE_IDENTIFIERS);
    setBulkFieldError(null);
    setBulkNotice(null);
  }, []);

  const clearBulk = useCallback(() => {
    cancelBulkVerification();
    setBulkText('');
    setBulkResults([]);
    setHasSubmittedBulk(false);
    setBulkFieldError(null);
    setBulkNotice(null);
    setBulkProgress(null);
  }, [cancelBulkVerification]);

  const clearSingle = useCallback(() => {
    cancelSingleRequest();
    setSingleInput('');
    setSingleFieldError(null);
    setSingleResult(null);
    setSingleApiError(null);
    setSingleLoading(false);
  }, [cancelSingleRequest]);

  return {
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
  };
}
