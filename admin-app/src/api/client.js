import axios from 'axios';

export const adminApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
});

let activeRequests = 0;
let activeMutations = 0;
const listeners = new Set();

function emitState(toast = null) {
  const payload = { activeRequests, activeMutations, toast };
  listeners.forEach((fn) => fn(payload));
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
  if (data?.message && typeof data.message === 'string') return data.message;
  const method = (config?.method || '').toLowerCase();
  const url = config?.url || '';
  if (url.includes('/auth/login')) return 'Signed in successfully';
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
  const silent = isSilentUrl(config.url);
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

    const toast = cfg._trackedMut
      ? { id: Date.now() + Math.random(), severity: 'success', message: buildSuccessMessage(cfg, res.data) }
      : null;
    if (cfg._trackedReq || toast) emitState(toast);
    return res;
  },
  (err) => {
    const cfg = err.config || {};
    if (cfg._trackedReq) activeRequests = Math.max(0, activeRequests - 1);
    if (cfg._trackedMut) activeMutations = Math.max(0, activeMutations - 1);

    const msg =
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
