import axios from 'axios';

export function resolveDefaultApiBaseUrl() {
  const configured = (import.meta.env.VITE_API_URL || '').trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/api/v1';
  }
  return 'http://localhost:5000/api/v1';
}

const API_BASE_URL = resolveDefaultApiBaseUrl();

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Translate technical HTTP/network failures into clear, restrained public messages
 * without exposing stack traces or internal backend/database architecture.
 */
export function normalizeApiError(error) {
  if (axios.isAxiosError(error)) {
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return {
        status: 0,
        code: 'CANCELLED',
        message: 'Verification request was cancelled.',
        cancelled: true,
        payload: null,
      };
    }

    const status = error.response?.status || 0;
    const data = error.response?.data;

    if (error.code === 'ECONNABORTED' || status === 504) {
      return {
        status: status || 504,
        code: 'API_TIMEOUT',
        message: 'The verification service timed out. Please try again shortly.',
        payload: typeof data === 'object' ? data : null,
      };
    }

    if (status === 429) {
      return {
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many verification requests right now. Please wait a few seconds and try again.',
        payload: typeof data === 'object' ? data : null,
      };
    }

    if (data && typeof data === 'object') {
      const publicMsg =
        status >= 500
          ? data.message || "We couldn't retrieve the information right now. Please try again shortly."
          : data.message || "We couldn't complete this verification request.";
      return {
        status,
        code: data.error || 'VERIFICATION_ERROR',
        message: publicMsg,
        payload: data,
      };
    }

    return {
      status,
      code: 'SERVICE_UNAVAILABLE',
      message: "We couldn't retrieve the information right now. Please try again shortly.",
      payload: null,
    };
  }

  return {
    status: 0,
    code: 'UNEXPECTED_ERROR',
    message: "We couldn't retrieve the information right now. Please try again shortly.",
    payload: null,
  };
}

export async function verifyCinLive(cin, { signal } = {}) {
  try {
    const response = await apiClient.get(`/companies/${encodeURIComponent(cin)}`, {
      signal,
      timeout: 22000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function verifyLlpin(llpin, { signal } = {}) {
  try {
    const response = await apiClient.get(`/llps/${encodeURIComponent(llpin)}`, {
      signal,
      timeout: 15000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function verifyBulkIdentifiers(identifiers, { signal } = {}) {
  try {
    const response = await apiClient.post(
      '/validate',
      { identifiers },
      { signal, timeout: 45000 }
    );
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export { API_BASE_URL };
