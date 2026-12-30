import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

function resolveDefaultBaseUrl() {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    '';
  const host = hostUri.split(':')[0];
  // In local Expo Go / LAN dev, reuse the machine IP that served the JS bundle.
  if (host && /^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    return `http://${host}:4000/api/v1`;
  }
  return 'http://localhost:4000/api/v1';
}

const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const defaultBaseUrl = resolveDefaultBaseUrl();

export const API_URL =
  envUrl && !envUrl.includes('your-api-url') ? envUrl : defaultBaseUrl;

export const api = axios.create({
  baseURL: API_URL,
  timeout: 45000,
});

let sessionExpiredHandler = null;
let refreshPromise = null;

export function setSessionExpiredHandler(fn) {
  sessionExpiredHandler = fn;
}

const SKIP_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/google',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
];

function shouldSkipRefresh(url = '') {
  return SKIP_REFRESH_PATHS.some((p) => url.includes(p));
}

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = await AsyncStorage.getItem('owner_refresh_token');
    if (!refreshToken) {
      throw new Error('NO_REFRESH_TOKEN');
    }
    const res = await axios.post(
      `${API_URL}/auth/refresh`,
      { refreshToken },
      { timeout: 30000 }
    );
    const nextAccess = res.data?.accessToken;
    const nextRefresh = res.data?.refreshToken;
    if (!nextAccess) {
      throw new Error('INVALID_REFRESH_RESPONSE');
    }
    const updates = [['owner_token', nextAccess]];
    if (nextRefresh) updates.push(['owner_refresh_token', nextRefresh]);
    await AsyncStorage.multiSet(updates);
    return nextAccess;
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('owner_token');
  const businessId = await AsyncStorage.getItem('owner_business_id');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (businessId) {
    config.headers['x-business-id'] = businessId;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config;
    const status = err.response?.status;
    if (
      status !== 401 ||
      !original ||
      original._retry ||
      shouldSkipRefresh(original.url)
    ) {
      return Promise.reject(err);
    }

    original._retry = true;
    try {
      const nextAccess = await refreshAccessToken();
      original.headers = original.headers || {};
      original.headers.Authorization = `Bearer ${nextAccess}`;
      return api(original);
    } catch {
      await AsyncStorage.multiRemove([
        'owner_token',
        'owner_refresh_token',
        'owner_business_id',
      ]);
      if (sessionExpiredHandler) sessionExpiredHandler();
      return Promise.reject(err);
    }
  }
);

