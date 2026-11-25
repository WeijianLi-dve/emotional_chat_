import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ROLE_PERMISSIONS, type AdminRole, type Permission } from '../rbac';

export interface AdminUser {
  user_id: string;
  username: string;
  role: AdminRole | 'user';
  is_active: boolean;
  email?: string | null;
  phone?: string | null;
  email_verified?: boolean;
  phone_verified?: boolean;
  disabled_reason?: string | null;
  created_at?: string | null;
  session_count?: number;
  message_count?: number;
  last_active_at?: string | null;
  has_temporary_password?: boolean;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: AdminUser;
}

const ACCESS_TOKEN_KEY = 'xinyu_admin_access_token';
const REFRESH_TOKEN_KEY = 'xinyu_admin_refresh_token';
const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api-proxy';
export const apiBaseUrl = BASE_URL;

export const getAccessToken = () => localStorage.getItem(ACCESS_TOKEN_KEY);
export const getRefreshToken = () => localStorage.getItem(REFRESH_TOKEN_KEY);

export const storeTokens = (accessToken: string, refreshToken?: string) => {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
};

export const clearTokens = () => {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
};

export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
});

const refreshClient = axios.create({ baseURL: BASE_URL, timeout: 15000 });

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & {
      _retry?: boolean;
      skipAuthRefresh?: boolean;
    }) | undefined;
    const refreshToken = getRefreshToken();
    if (
      error.response?.status === 401 &&
      refreshToken &&
      original &&
      !original._retry &&
      !original.skipAuthRefresh
    ) {
      original._retry = true;
      try {
        const { data } = await refreshClient.post<LoginResponse>(
          `${BASE_URL}/auth/refresh`,
          { refresh_token: refreshToken }
        );
        storeTokens(data.access_token, data.refresh_token);
        window.dispatchEvent(new CustomEvent('admin-auth-refreshed', { detail: data.user }));
        original.headers.Authorization = `Bearer ${data.access_token}`;
        return api(original);
      } catch {
        clearTokens();
        window.dispatchEvent(new Event('admin-auth-expired'));
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  login: async (username: string, password: string, mfaCode?: string) => {
    const { data } = await api.post<LoginResponse>('/auth/admin/login', {
      username,
      password,
      ...(mfaCode ? { mfa_code: mfaCode } : {}),
    });
    storeTokens(data.access_token, data.refresh_token);
    return data.user;
  },
  completeSso: async (code: string) => {
    const { data } = await api.post<LoginResponse>('/auth/sso/exchange', { code });
    storeTokens(data.access_token, data.refresh_token);
    return data.user;
  },
  me: async () => {
    const { data } = await api.get<AdminUser>('/auth/me');
    if (!['admin', 'super_admin'].includes(data.role)) {
      clearTokens();
      throw new Error('当前账号没有管理端权限');
    }
    return data;
  },
  logout: async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearTokens();
    }
  },
};

export const hasPermission = (
  role: AdminRole | 'user' | undefined,
  permission: Permission
) => {
  if (!role || role === 'user') return false;
  return ROLE_PERMISSIONS[role].includes(permission);
};
