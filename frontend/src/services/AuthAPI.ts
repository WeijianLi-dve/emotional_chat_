import axios from 'axios';
import {
  getAppLockToken,
  getStoredToken,
  storeTokens,
  clearStoredToken,
} from './tokenStorage';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const authHeaders = () => {
  const token = getStoredToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(getAppLockToken()
      ? { 'X-App-Lock-Token': getAppLockToken() as string }
      : {}),
  };
};

const saveSession = (data) => {
  storeTokens(data.access_token);
  return data.user;
};

class AuthAPI {
  static async login(username, password, mfaCode) {
    const response = await axios.post(
      `${API_BASE_URL}/auth/login`,
      {
        username,
        password,
        ...(mfaCode ? { mfa_code: mfaCode } : {}),
      },
      { withCredentials: true },
    );
    return saveSession(response.data);
  }

  static async register(username, password) {
    const response = await axios.post(
      `${API_BASE_URL}/auth/register`,
      { username, password },
      { withCredentials: true },
    );
    return saveSession(response.data);
  }

  static async me() {
    try {
      const response = await axios.get(`${API_BASE_URL}/auth/me`, {
        headers: authHeaders(),
        withCredentials: true,
      });
      return response.data;
    } catch (error) {
      if (error.response?.status !== 401) throw error;
      await AuthAPI.refresh();
      const response = await axios.get(`${API_BASE_URL}/auth/me`, {
        headers: authHeaders(),
        withCredentials: true,
      });
      return response.data;
    }
  }

  static async refresh() {
    const response = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      {},
      { withCredentials: true },
    );
    saveSession(response.data);
    return response.data;
  }

  static async requestPasswordReset(account: string) {
    const response = await axios.post(
      `${API_BASE_URL}/auth/password-reset/request`,
      { account },
    );
    return response.data;
  }

  static async confirmPasswordReset(token: string, newPassword: string) {
    const response = await axios.post(
      `${API_BASE_URL}/auth/password-reset/confirm`,
      { token, new_password: newPassword },
    );
    return response.data;
  }

  static async changePassword(currentPassword: string, newPassword: string) {
    const response = await axios.post(
      `${API_BASE_URL}/auth/change-password`,
      {
        current_password: currentPassword,
        new_password: newPassword,
      },
      { headers: authHeaders() },
    );
    return response.data;
  }

  static async logout() {
    try {
      await axios.post(
        `${API_BASE_URL}/auth/logout`,
        {},
        { headers: authHeaders(), withCredentials: true },
      );
    } finally {
      clearStoredToken();
    }
  }
}

export default AuthAPI;
