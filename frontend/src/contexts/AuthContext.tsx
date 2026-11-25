import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AuthAPI from '../services/AuthAPI';
import { clearStoredToken, getStoredToken } from '../services/tokenStorage';

const AuthContext = createContext<any>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  const logout = useCallback(async () => {
    try {
      await AuthAPI.logout();
    } finally {
      clearStoredToken();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        if (!getStoredToken()) {
          await AuthAPI.refresh();
        }
        const currentUser = await AuthAPI.me();
        if (active) setUser(currentUser);
      } catch {
        clearStoredToken();
      } finally {
        if (active) setInitializing(false);
      }
    };
    restore();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleRefreshed = (event) => {
      if (event.detail) setUser(event.detail);
    };
    window.addEventListener('xinyu-auth-refreshed', handleRefreshed);
    return () => window.removeEventListener('xinyu-auth-refreshed', handleRefreshed);
  }, []);

  useEffect(() => {
    const handleExpired = () => {
      clearStoredToken();
      setUser(null);
    };
    window.addEventListener('xinyu-auth-expired', handleExpired);
    return () => window.removeEventListener('xinyu-auth-expired', handleExpired);
  }, []);

  const login = useCallback(async (username, password, mfaCode) => {
    const nextUser = await AuthAPI.login(username, password, mfaCode);
    setUser(nextUser);
    return nextUser;
  }, []);

  const register = useCallback(async (username, password) => {
    const nextUser = await AuthAPI.register(username, password);
    setUser(nextUser);
    return nextUser;
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, initializing, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};
