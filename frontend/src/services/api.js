import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(
  /\/+$/,
  ''
);

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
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
        payload: error.response.data,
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

function buildAdminHeaders(adminToken) {
  const trimmed = (adminToken || '').trim();
  return trimmed ? { 'X-Admin-Token': trimmed } : {};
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

export async function getCompanies(params = {}) {
  try {
    const response = await apiClient.get('/companies', { params });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function downloadCompaniesCsv(params = {}) {
  try {
    const response = await apiClient.get('/companies/export', {
      params,
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `companies-export-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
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

export async function getLLPs(params = {}) {
  try {
    const response = await apiClient.get('/llps', { params });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function downloadLLPsCsv(params = {}) {
  try {
    const response = await apiClient.get('/llps/export', {
      params,
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `llps-export-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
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

export async function getImportHistory(params = {}) {
  try {
    const response = await apiClient.get('/imports', { params });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getDataSources() {
  try {
    const response = await apiClient.get('/sources');
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function importCompanyMaster({ limit = 10, page_size = 10, offset = 0 }, adminToken = '') {
  try {
    const response = await apiClient.post(
      '/import/company-master',
      { limit, page_size, offset },
      { headers: buildAdminHeaders(adminToken), timeout: 60000 }
    );
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function uploadCompanyDataset(file, adminToken = '') {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/import/companies/upload', formData, {
      headers: {
        ...buildAdminHeaders(adminToken),
        'Content-Type': 'multipart/form-data',
      },
      timeout: 60000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function uploadLlpDataset(file, adminToken = '') {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/import/llps/upload', formData, {
      headers: {
        ...buildAdminHeaders(adminToken),
        'Content-Type': 'multipart/form-data',
      },
      timeout: 60000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export { API_BASE_URL };
