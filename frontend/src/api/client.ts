import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { config } from '@/lib/config';
import { useAuthStore } from '@/store/auth.store';
import { getAuthTokenCookie } from '@/lib/cookies';
import { ApiResponse } from '@/types/api.types';

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;

  constructor(message: string, status?: number, isNetworkError: boolean = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

/**
 * Axios HTTP Client
 * Secure cookie-based authentication with HTTP-only cookies and JSON headers.
 * All credentials (cookies) are managed automatically by the browser via withCredentials: true.
 */
export const apiClient: AxiosInstance = axios.create({
  baseURL: config.apiBaseUrl,
  withCredentials: true,
  timeout: config.defaultTimeout,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Request interceptor: attach Authorization header if token exists in cookie
apiClient.interceptors.request.use((reqConfig) => {
  if (typeof window !== 'undefined') {
    const token = getAuthTokenCookie();
    if (token && !reqConfig.headers.Authorization) {
      reqConfig.headers.Authorization = `Bearer ${token}`;
    }
  }
  return reqConfig;
});

// Response interceptor with strict error sanitization and 401 session eviction
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    // 0. Handle 401 Unauthorized: Session expired or account revoked
    // NOTE: Do not trigger session eviction/logout if the 401 was a failed credential response on login/register/me endpoints!
    const requestUrl = error.config?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/me');

    if (error.response?.status === 401 && !isAuthEndpoint) {
      try {
        useAuthStore.getState().logout();
        if (typeof window !== 'undefined') {
          const currentPath = window.location.pathname;
          if (
            !currentPath.includes('/login') &&
            !currentPath.includes('/register') &&
            currentPath !== '/'
          ) {
            if (currentPath.startsWith('/priest') && !currentPath.startsWith('/priests')) {
              window.location.href = '/priest/login';
            } else if (currentPath.startsWith('/admin')) {
              window.location.href = '/admin/login';
            } else if (
              currentPath.startsWith('/user') ||
              currentPath.startsWith('/priests') ||
              currentPath.startsWith('/bookings') ||
              currentPath.startsWith('/addresses') ||
              currentPath.startsWith('/profile')
            ) {
              window.location.href = '/user/login';
            }
          }
        }
      } catch {
        // Ignore browser environment errors
      }
    }

    // Preserve Axios cancellation errors so callers can ignore aborted requests
    if (axios.isCancel(error) || error?.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    const status: number | undefined = error.response?.status;

    // 1. Sanitized server-returned operational message
    if (error.response?.data?.message && typeof error.response.data.message === 'string') {
      return Promise.reject(new ApiError(error.response.data.message, status, false));
    }

    // 2. Network connectivity issue
    if (!error.response) {
      return Promise.reject(
        new ApiError(
          'Unable to connect to the PujaCircle server. Please check your internet connection.',
          undefined,
          true
        )
      );
    }

    // 3. Fallback for 500 or unexpected exceptions
    return Promise.reject(
      new ApiError(
        'An unexpected server error occurred. Please try again in a few moments.',
        status,
        false
      )
    );
  }
);

export const apiGet = <T = unknown>(url: string, reqConfig?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
  apiClient.get(url, reqConfig) as Promise<ApiResponse<T>>;

export const apiPost = <T = unknown>(
  url: string,
  data?: unknown,
  reqConfig?: AxiosRequestConfig
): Promise<ApiResponse<T>> => apiClient.post(url, data, reqConfig) as Promise<ApiResponse<T>>;

export const apiPut = <T = unknown>(
  url: string,
  data?: unknown,
  reqConfig?: AxiosRequestConfig
): Promise<ApiResponse<T>> => apiClient.put(url, data, reqConfig) as Promise<ApiResponse<T>>;

export const apiPatch = <T = unknown>(
  url: string,
  data?: unknown,
  reqConfig?: AxiosRequestConfig
): Promise<ApiResponse<T>> => apiClient.patch(url, data, reqConfig) as Promise<ApiResponse<T>>;

export const apiDelete = <T = unknown>(url: string, reqConfig?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
  apiClient.delete(url, reqConfig) as Promise<ApiResponse<T>>;
