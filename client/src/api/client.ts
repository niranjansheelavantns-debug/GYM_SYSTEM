import axios from 'axios';
import { useAuthStore } from '../stores/authStore';
import { getMockResponse } from './mockData';

const apiClient = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 3000,
});

// Attach token to every request
apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Interceptor: if backend is offline or unreachable, seamlessly provide Demo Mock response!
apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    // If backend 401 Unauthorized
    if (err.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/auth';
      return Promise.reject(err);
    }

    // Check if backend is offline:
    // When Vite's dev server proxy can't connect to port 3000, it returns 500 with AggregateError (ECONNREFUSED)
    // Or network errors, 502, 503, 504, 404 proxy routes
    const isBackendOffline =
      !err.response ||
      err.code === 'ERR_NETWORK' ||
      err.code === 'ECONNABORTED' ||
      (err.response?.status >= 500) ||
      (err.response?.status === 404 && err.config?.url);

    if (isBackendOffline) {
      console.warn(`[GYMVERSE Demo Mode] Backend offline. Using mock response for: ${err.config?.url}`);
      let reqData = err.config?.data;
      if (typeof reqData === 'string') {
        try { reqData = JSON.parse(reqData); } catch {}
      }
      if (!reqData && err.config?.params) {
        reqData = err.config.params;
      }
      const mockRes = getMockResponse(err.config?.method || 'get', err.config?.url || '', reqData);
      return Promise.resolve(mockRes);
    }

    return Promise.reject(err);
  }
);

export default apiClient;
