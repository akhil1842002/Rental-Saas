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

