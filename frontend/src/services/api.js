import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(
  /\/+$/,
  ''
);

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

// Ensure FormData lets the browser set multipart/form-data with its exact boundary,
// while JSON requests automatically receive application/json.
apiClient.interceptors.request.use((config) => {
  if (config.data instanceof FormData) {
    if (config.headers) {
      delete config.headers['Content-Type'];
    }
  } else if (config.headers && !config.headers['Content-Type']) {
    config.headers['Content-Type'] = 'application/json';
  }
  return config;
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

function triggerCsvDownload(blobData, filename) {
  const blob = new Blob([blobData], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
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
    triggerCsvDownload(response.data, `companies-export-${new Date().toISOString().slice(0, 10)}.csv`);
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
    triggerCsvDownload(response.data, `llps-export-${new Date().toISOString().slice(0, 10)}.csv`);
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

export async function downloadImportRejectedCsv(importId) {
  try {
    const response = await apiClient.get(`/imports/${encodeURIComponent(importId)}/errors/export`, {
      responseType: 'blob',
    });
    triggerCsvDownload(response.data, `import-${importId}-rejected-records.csv`);
    return true;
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

export async function testCompanyMasterApi(adminToken = '') {
  try {
    const response = await apiClient.get('/import/company-master/test', {
      headers: buildAdminHeaders(adminToken),
      timeout: 30000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getCompanyImportStatus(importId = null) {
  try {
    const params = importId ? { import_id: importId } : {};
    const response = await apiClient.get('/import/company-master/status', { params });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function startCompanyMasterImport(
  { batch_size = 100, limit = null, offset = 0, resume_from_last = false },
  adminToken = ''
) {
  try {
    const body = { batch_size, offset, resume_from_last };
    if (limit !== null && limit !== '' && limit !== undefined) {
      body.limit = Number(limit);
    }
    const response = await apiClient.post('/import/company-master/start', body, {
      headers: buildAdminHeaders(adminToken),
      timeout: 30000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function pauseCompanyMasterImport(importId = null, adminToken = '') {
  try {
    const body = importId ? { import_id: importId } : {};
    const response = await apiClient.post('/import/company-master/pause', body, {
      headers: buildAdminHeaders(adminToken),
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function resumeCompanyMasterImport(
  { import_id = null, batch_size = null, limit = null } = {},
  adminToken = ''
) {
  try {
    const body = {};
    if (import_id) body.import_id = import_id;
    if (batch_size) body.batch_size = Number(batch_size);
    if (limit) body.limit = Number(limit);
    const response = await apiClient.post('/import/company-master/resume', body, {
      headers: buildAdminHeaders(adminToken),
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function cancelCompanyMasterImport(importId = null, adminToken = '') {
  try {
    const body = importId ? { import_id: importId } : {};
    const response = await apiClient.post('/import/company-master/cancel', body, {
      headers: buildAdminHeaders(adminToken),
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function retryCompanyMasterFailedBatches(importId = null, adminToken = '') {
  try {
    const body = importId ? { import_id: importId } : {};
    const response = await apiClient.post('/import/company-master/retry-failed', body, {
      headers: buildAdminHeaders(adminToken),
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function getImportBatches(importId, params = {}) {
  try {
    const response = await apiClient.get(`/imports/${encodeURIComponent(importId)}/batches`, { params });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function previewDatasetFile(file, datasetKind = 'llp', adminToken = '') {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('dataset_kind', datasetKind);
    const response = await apiClient.post('/import/preview', formData, {
      headers: buildAdminHeaders(adminToken),
      timeout: 120000,
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function uploadCompanyDataset(file, adminToken = '', columnMapping = null, onProgress = null) {
  try {
    const formData = new FormData();
    formData.append('file', file);
    if (columnMapping) {
      formData.append('column_mapping', JSON.stringify(columnMapping));
    }
    const response = await apiClient.post('/import/companies/upload', formData, {
      headers: buildAdminHeaders(adminToken),
      timeout: 300000,
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function uploadLlpDataset(file, adminToken = '', columnMapping = null, onProgress = null) {
  try {
    const formData = new FormData();
    formData.append('file', file);
    if (columnMapping) {
      formData.append('column_mapping', JSON.stringify(columnMapping));
    }
    const response = await apiClient.post('/import/llps/upload', formData, {
      headers: buildAdminHeaders(adminToken),
      timeout: 300000,
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export { API_BASE_URL };
