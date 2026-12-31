import { useCallback, useMemo, useRef, useState } from 'react';
import {
  verifyBulkIdentifiers,
  verifyCinLive,
  verifyLlpin,
} from '../services/api';
import {
  annotateDuplicates,
  MAX_BULK_IDENTIFIERS,
} from '../utils/formatters';
import {
  summarizeDetectedInput,
  validateAnyIdentifierLocal,
} from '../utils/validators';
import { getVerificationMeta } from '../utils/verificationStatus';

const CIN_CHUNK_SIZE = 15;
const LLPIN_CHUNK_SIZE = 100;

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export function useVerification() {
  const [inputText, setInputText] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [submissionType, setSubmissionType] = useState(null); // 'SINGLE' | 'BULK' | null
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);

  const [singleResult, setSingleResult] = useState(null);
  const [singleApiError, setSingleApiError] = useState(null);
  const [bulkResults, setBulkResults] = useState([]);

  const abortRef = useRef(null);
  const requestIdRef = useRef(0);

  const detection = useMemo(() => summarizeDetectedInput(inputText), [inputText]);

  const bulkSummary = useMemo(() => {
    const total = bulkResults.length;
    let verified = 0;
    let nameUnavailableCount = 0;
    let fallbackCount = 0;
    let invalid = 0;
    let notFound = 0;
    let failed = 0;

    const uniqueKeys = new Set();

    for (const item of bulkResults) {
      const key =
        item.normalized_identifier || String(item.original_input || '').trim().toUpperCase();
      uniqueKeys.add(key);

      const meta = getVerificationMeta(item);
      if (meta.code === 'RECORD_FOUND') {
        verified += 1;
        if (meta.isFallback) fallbackCount += 1;
      } else if (meta.code === 'NAME_UNAVAILABLE') {
        verified += 1;
        nameUnavailableCount += 1;
        if (meta.isFallback) fallbackCount += 1;
      } else if (meta.code === 'INVALID_INPUT') {
        invalid += 1;
      } else if (meta.code === 'LOOKUP_FAILED') {
        failed += 1;
      } else if (meta.code === 'NO_MATCH') {
        notFound += 1;
      }
    }

    return {
      total,
      verified,
      nameUnavailableCount,
      fallbackCount,
      invalid,
      notFound,
      failed,
      duplicateRows: Math.max(0, total - uniqueKeys.size),
    };
  }, [bulkResults]);

  const cancelActive = useCallback(() => {
    requestIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLoading(false);
  }, []);

  const clearAll = useCallback(
    (inputRef = null) => {
      cancelActive();
      setInputText('');
      setFieldError(null);
      setSubmissionType(null);
      setSingleResult(null);
      setSingleApiError(null);
      setBulkResults([]);
      setProgress(null);
      inputRef?.current?.focus();
    },
    [cancelActive]
  );

  const submitVerification = useCallback(
    async (inputRef = null) => {
      const { tokens } = detection;

      if (tokens.length === 0) {
        setFieldError({
          headline: 'Please enter a CIN or LLPIN to continue.',
          reason:
            'Enter a 21-character CIN (e.g., L17110MH1973PLC019786) or an LLPIN (e.g., AAA-1234), or paste multiple identifiers.',
          remediation: null,
        });
        inputRef?.current?.focus();
        return;
      }

      if (tokens.length > MAX_BULK_IDENTIFIERS) {
        setFieldError({
          headline: `Maximum batch limit exceeded (${tokens.length} / ${MAX_BULK_IDENTIFIERS}).`,
          reason: `You entered ${tokens.length} identifiers, which exceeds the maximum supported batch size of ${MAX_BULK_IDENTIFIERS} identifiers per request.`,
          remediation: `Your input has not been truncated. Please split your list into batches of up to ${MAX_BULK_IDENTIFIERS} identifiers and try again.`,
        });
        inputRef?.current?.focus();
        return;
      }

      // Single-identifier smart route
      if (tokens.length === 1) {
        const localCheck = validateAnyIdentifierLocal(tokens[0]);
        if (!localCheck.format_valid) {
          const exampleHint =
            localCheck.identifier_type === 'CIN'
              ? 'Expected format example: L17110MH1973PLC019786'
              : localCheck.identifier_type === 'LLPIN'
                ? 'Expected format example: AAA-1234'
                : 'Expected examples: L17110MH1973PLC019786 (CIN) or AAA-1234 (LLPIN)';

          setFieldError({
            headline:
              localCheck.headlineError ||
              'Invalid identifier format. Please enter a valid CIN or LLPIN.',
            reason: localCheck.errors?.[0]?.reason || null,
            remediation: exampleHint,
          });
          inputRef?.current?.focus();
          return;
        }

        cancelActive();
        const requestId = ++requestIdRef.current;
        const controller = new AbortController();
        abortRef.current = controller;

        setFieldError(null);
        setBulkResults([]);
        setProgress(null);
        setSingleResult(null);
        setSingleApiError(null);
        setSubmissionType('SINGLE');
        setLoading(true);

        try {
          const data =
            localCheck.identifier_type === 'CIN'
              ? await verifyCinLive(localCheck.normalized_identifier, { signal: controller.signal })
              : await verifyLlpin(localCheck.normalized_identifier, { signal: controller.signal });
          if (requestIdRef.current !== requestId) return;
          setSingleResult(data);
        } catch (err) {
          if (err.cancelled || requestIdRef.current !== requestId) {
            return;
          }
          if (err.payload && typeof err.payload === 'object' && 'validation_status' in err.payload) {
            setSingleResult(err.payload);
            if (err.status >= 500 || err.status === 429 || err.payload.database_status === 'API_ERROR') {
              setSingleApiError(
                err.payload.message ||
                  err.message ||
                  "We couldn't retrieve the information right now. Please try again shortly."
              );
            }
          } else {
            setSingleApiError(
              err.message ||
                "We couldn't retrieve the information right now. Please try again shortly."
            );
          }
        } finally {
          if (abortRef.current === controller && requestIdRef.current === requestId) {
            abortRef.current = null;
            setLoading(false);
          }
        }
        return;
      }

      // Multi-identifier smart bulk route (mixed CINs, LLPINs, duplicates, and invalids)
      cancelActive();
      const requestId = ++requestIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      setFieldError(null);
      setSingleResult(null);
      setSingleApiError(null);
      setSubmissionType('BULK');
      setLoading(true);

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

      const serverResultsByKey = new Map();

      const buildCurrentRows = () =>
        annotateDuplicates(
          localValidated.map((localItem) => {
            if (!localItem.format_valid) {
              return {
                ...localItem,
                database_status: 'NOT_CHECKED',
                verification_status: 'INVALID_INPUT',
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
        setProgress(null);
        setLoading(false);
        return;
      }

      let completedChunks = 0;
      let processedUnique = 0;
      setProgress({
        completedChunks: 0,
        totalChunks: allChunks.length,
        processedUnique: 0,
        totalUnique,
        percent: 0,
      });
      setBulkResults(buildCurrentRows());

      try {
        for (const chunk of allChunks) {
          if (controller.signal.aborted || requestIdRef.current !== requestId) {
            return;
          }

          try {
            const response = await verifyBulkIdentifiers(chunk, { signal: controller.signal });
            if (requestIdRef.current !== requestId) return;
            for (const item of response.results || []) {
              const key =
                item.normalized_identifier || String(item.original_input || '').trim().toUpperCase();
              serverResultsByKey.set(key, item);
            }
          } catch (err) {
            if (err.cancelled || requestIdRef.current !== requestId) {
              return;
            }
            for (const key of chunk) {
              const localFallbackItem =
                localValidated.find((x) => x.normalized_identifier === key) || {};
              serverResultsByKey.set(key, {
                ...localFallbackItem,
                database_status: 'API_ERROR',
                verification_status: 'LOOKUP_FAILED',
                lookup_source: 'API_ERROR',
                error_type: err.code || 'SERVICE_UNAVAILABLE',
                message:
                  err.message ||
                  "We couldn't retrieve this information right now. Please try again shortly.",
                record: null,
              });
            }
          }

          if (requestIdRef.current !== requestId) return;
          completedChunks += 1;
          processedUnique += chunk.length;
          setProgress({
            completedChunks,
            totalChunks: allChunks.length,
            processedUnique,
            totalUnique,
            percent: Math.round((processedUnique / Math.max(1, totalUnique)) * 100),
          });
          setBulkResults(buildCurrentRows());
        }
      } finally {
        if (abortRef.current === controller && requestIdRef.current === requestId) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [cancelActive, detection]
  );

  return {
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
  };
}
