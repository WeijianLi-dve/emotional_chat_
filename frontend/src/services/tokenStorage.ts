export const AUTH_TOKEN_KEY = 'emotional_chat_access_token';
const LEGACY_REFRESH_TOKEN_KEY = 'emotional_chat_refresh_token';
const APP_LOCK_TOKEN_KEY = 'emotional_chat_app_lock_token';

export const getStoredToken = (): string | null =>
  sessionStorage.getItem(AUTH_TOKEN_KEY);

export const getStoredRefreshToken = (): string | null => null;

export const storeToken = (token: string): void => {
  sessionStorage.setItem(AUTH_TOKEN_KEY, token);
};

export const storeTokens = (
  accessToken: string,
  _refreshToken?: string | null,
): void => {
  sessionStorage.setItem(AUTH_TOKEN_KEY, accessToken);
  localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
};

export const clearStoredToken = (): void => {
  sessionStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(APP_LOCK_TOKEN_KEY);
};

export const getAppLockToken = (): string | null =>
  sessionStorage.getItem(APP_LOCK_TOKEN_KEY);

export const storeAppLockToken = (token: string): void => {
  sessionStorage.setItem(APP_LOCK_TOKEN_KEY, token);
};

export const clearAppLockToken = (): void => {
  sessionStorage.removeItem(APP_LOCK_TOKEN_KEY);
};
