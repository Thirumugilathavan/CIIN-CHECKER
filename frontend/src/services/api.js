import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(
  /\/+$/,
  ''
);

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function normalizeApiError(error) {
  if (axios.isAxiosError(error)) {
    if (error.response?.data && typeof error.response.data === 'object') {
      return {
        status: error.response.status,
        code: error.response.data.error || 'API_ERROR',
        message:
          error.response.data.message ||
          `Request failed with HTTP status ${error.response.status}.`,
        details: error.response.data.details || null,
      };
    }

    if (error.code === 'ECONNABORTED') {
      return {
        status: 0,
        code: 'REQUEST_TIMEOUT',
        message: 'The request timed out while waiting for the Flask backend.',
        details: null,
      };
    }

    return {
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        'Unable to reach the backend API. Verify that the Flask server is running and CORS is configured.',
      details: null,
    };
  }

  return {
    status: 0,
    code: 'UNEXPECTED_ERROR',
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    details: null,
  };
}

export async function checkBackend() {
  try {
    const response = await apiClient.get('/health');
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data) {
      return {
        ...error.response.data,
        httpStatus: error.response.status,
      };
    }
    throw normalizeApiError(error);
  }
}

export async function validateIdentifiers(identifiers) {
  try {
    const response = await apiClient.post('/validate', { identifiers });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getCompany(cin) {
  try {
    const response = await apiClient.get(`/companies/${encodeURIComponent(cin)}`);
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getLLP(llpin) {
  try {
    const response = await apiClient.get(`/llps/${encodeURIComponent(llpin)}`);
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getStatistics() {
  try {
    const response = await apiClient.get('/stats');
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export { API_BASE_URL };
