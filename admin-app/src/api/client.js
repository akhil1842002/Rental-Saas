import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const adminApi = axios.create({
  baseURL: BASE_URL,
});

let activeRequests = 0;
let activeMutations = 0;
let unauthorizedHandler = null;
let handlingUnauthorized = false;
let refreshPromise = null;
const listeners = new Set();

const SKIP_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/forgot-password', '/auth/reset-password'];

function shouldSkipRefresh(url = '') {
  return SKIP_REFRESH_PATHS.some((p) => url.includes(p));
}

async function refreshAdminToken() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = localStorage.getItem('admin_refresh_token');
    if (!refreshToken) {
      throw new Error('NO_REFRESH_TOKEN');
    }
    const res = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken });
    const nextAccess = res.data?.accessToken;
    const nextRefresh = res.data?.refreshToken;
    if (!nextAccess) {
      throw new Error('INVALID_REFRESH_RESPONSE');
    }
    localStorage.setItem('admin_token', nextAccess);
    if (nextRefresh) localStorage.setItem('admin_refresh_token', nextRefresh);
    handlingUnauthorized = false;
    return nextAccess;
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

function emitState(toast = null) {
  const payload = { activeRequests, activeMutations, toast };
  listeners.forEach((fn) => fn(payload));
}

export function emitToast(severity, message) {
  if (!message) return;
  emitState({ id: Date.now() + Math.random(), severity, message });
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function subscribeApiFeedback(listener) {
  listeners.add(listener);
  listener({ activeRequests, activeMutations, toast: null });
  return () => listeners.delete(listener);
}

const MUTATION_METHODS = new Set(['post', 'put', 'patch', 'delete']);

function isSilentUrl(url = '') {
  return url.includes('/notifications') || url.includes('/users/me');
}

function buildSuccessMessage(config, data) {
  const url = config?.url || '';
  if (url.includes('/auth/login')) return null;
  if (data?.message && typeof data.message === 'string') return data.message;
  const method = (config?.method || '').toLowerCase();
  if (url.includes('/mark-paid')) return 'Marked as paid';
  if (url.includes('/reset-password')) return 'Password reset successfully';
  if (url.includes('/bulk')) return 'Bulk action completed';
  if (method === 'delete') return 'Deleted successfully';
  if (method === 'post') return 'Saved successfully';
  if (method === 'patch' || method === 'put') return 'Updated successfully';
  return 'Done';
}

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const method = (config.method || 'get').toLowerCase();
  const silent = Boolean(config.silent) || isSilentUrl(config.url);
  if (!silent) {
    config._trackedReq = true;
    activeRequests += 1;
    if (MUTATION_METHODS.has(method)) {
      config._trackedMut = true;
      activeMutations += 1;
    }
    emitState(null);
  }
  return config;
});

adminApi.interceptors.response.use(
  (res) => {
    const cfg = res.config || {};
    if (cfg._trackedReq) activeRequests = Math.max(0, activeRequests - 1);
    if (cfg._trackedMut) activeMutations = Math.max(0, activeMutations - 1);
    if ((cfg.url || '').includes('/auth/login')) {
      handlingUnauthorized = false;
    }

    const successMsg = cfg._trackedMut ? buildSuccessMessage(cfg, res.data) : null;
    const toast = successMsg
      ? { id: Date.now() + Math.random(), severity: 'success', message: successMsg }
      : null;
    if (cfg._trackedReq || toast) emitState(toast);
    return res;
  },
  async (err) => {
    const cfg = err.config || {};
    if (cfg._trackedReq) activeRequests = Math.max(0, activeRequests - 1);
    if (cfg._trackedMut) activeMutations = Math.max(0, activeMutations - 1);

    const status = err.response?.status;
    const url = cfg.url || '';
    if (status === 401 && !shouldSkipRefresh(url)) {
      if (!cfg._retry) {
        cfg._retry = true;
        try {
          const nextAccess = await refreshAdminToken();
          cfg._trackedReq = false;
          cfg._trackedMut = false;
          cfg.headers = cfg.headers || {};
          cfg.headers.Authorization = `Bearer ${nextAccess}`;
          emitState(null);
          return adminApi(cfg);
        } catch {
          // Fall through to logout/redirect below
        }
      }

      const hadToken = Boolean(localStorage.getItem('admin_token'));
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_refresh_token');
      if (!handlingUnauthorized) {
        handlingUnauthorized = true;
        if (unauthorizedHandler) {
          unauthorizedHandler();
        } else if (typeof window !== 'undefined' && window.location.pathname !== '/') {
          window.location.href = '/';
        }
        const toast = hadToken && cfg._trackedReq
          ? { id: Date.now() + Math.random(), severity: 'error', message: 'Session expired. Please sign in again.' }
          : null;
        if (cfg._trackedReq || toast) emitState(toast);
      } else if (cfg._trackedReq) {
        emitState(null);
      }
      return Promise.reject(err);
    }

    const firstDetail = Array.isArray(err.response?.data?.details)
      ? err.response.data.details.find((d) => typeof d?.message === 'string' && d.message.trim())?.message
      : null;
    const msg =
      firstDetail ||
      err.response?.data?.error ||
      err.response?.data?.message ||
      err.message ||
      'Request failed';
    const toast = cfg._trackedReq
      ? { id: Date.now() + Math.random(), severity: 'error', message: msg }
      : null;
    if (cfg._trackedReq || toast) emitState(toast);
    return Promise.reject(err);
  }
);
