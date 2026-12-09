/**
 * src/services/api.js
 * -------------------
 * Centralized Axios instance for SmartCare Hospital:
 *  - Automatically injects the JWT bearer access token
 *  - Silent refresh-token rotation with a request queue (15-minute access tokens)
 *  - One helper for reading error messages from API failures
 *  - Authenticated file download helper (PDF receipts, CSV/PDF reports, lab uploads)
 */

import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Refresh rotation mutex & waiting queue
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
};

const PUBLIC_PATHS = ['/', '/doctors', '/login', '/register', '/forgot-password', '/reset-password'];

const clearAuthAndRedirect = () => {
  localStorage.removeItem('smartcare_access_token');
  localStorage.removeItem('smartcare_refresh_token');
  localStorage.removeItem('smartcare_user');
  if (typeof window !== 'undefined') {
    const path = window.location.pathname;
    const isPublic = PUBLIC_PATHS.some((p) => (p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`)));
    if (!isPublic) {
      const next = encodeURIComponent(`${path}${window.location.search}`);
      window.location.href = `/login?next=${next}`;
    }
  }
};

// Request Interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('smartcare_access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor with silent refresh rotation
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response &&
      error.response.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/login') &&
      !originalRequest.url?.includes('/auth/refresh') &&
      !originalRequest.url?.includes('/register')
    ) {
      const refreshToken = localStorage.getItem('smartcare_refresh_token');
      if (!refreshToken) {
        clearAuthAndRedirect();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const resp = await axios.post(`${API_BASE_URL}/auth/refresh/`, { refresh: refreshToken });
        const newAccess = resp.data.access;
        const newRefresh = resp.data.refresh || refreshToken;

        localStorage.setItem('smartcare_access_token', newAccess);
        localStorage.setItem('smartcare_refresh_token', newRefresh);
        api.defaults.headers.common.Authorization = `Bearer ${newAccess}`;

        processQueue(null, newAccess);
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearAuthAndRedirect();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

/**
 * Reads the message from a failed request. Every error response from the API
 * has the shape { detail, field? }. A response in another shape (`error`,
 * `message`, or an object of field errors) is still read, and the
 * caller-supplied line is the last resort.
 */
export const apiErrorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  const data = err?.response?.data;
  if (data) {
    if (typeof data === 'string') return data;
    const direct = data.detail || data.error || data.message;
    if (typeof direct === 'string') return direct;
    if (Array.isArray(direct)) return direct.map((d) => (typeof d === 'string' ? d : d?.message || '')).filter(Boolean).join(' ');
    if (direct && typeof direct === 'object') {
      const first = Object.values(direct).flat()[0];
      if (typeof first === 'string') return first;
    }
    const fieldErrors = Object.values(data).flat().filter((v) => typeof v === 'string');
    if (fieldErrors.length > 0) return fieldErrors.join(' ');
  }
  if (err?.code === 'ERR_NETWORK') return 'Could not reach the server. Check your connection and try again.';
  return fallback;
};

/**
 * Authenticated file download helper for PDFs, CSV reports, and lab report files.
 */
export const downloadAuthenticatedFile = async (endpoint, fallbackFilename) => {
  const response = await api.get(endpoint, { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;

  const disposition = response.headers['content-disposition'];
  let filename = fallbackFilename;
  if (disposition && disposition.includes('filename=')) {
    const match = disposition.match(/filename="?([^"]+)"?/);
    if (match?.[1]) filename = match[1];
  }

  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
};

export default api;
