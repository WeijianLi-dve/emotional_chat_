import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import {
  authApi,
  clearTokens,
  getAccessToken,
  hasPermission,
  type AdminUser,
} from '../api/client';
import type { Permission } from '../rbac';

interface AuthContextValue {
  user: AdminUser | null;
  loading: boolean;
  login: (username: string, password: string, mfaCode?: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const restore = async () => {
      if (!getAccessToken()) {
        setLoading(false);
        return;
      }
      try {
        setUser(await authApi.me());
      } catch {
        clearTokens();
      } finally {
        setLoading(false);
      }
    };
    restore();
  }, []);

  useEffect(() => {
    const handleExpired = () => setUser(null);
    const handleRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<AdminUser>).detail;
      if (detail) setUser(detail);
    };
    window.addEventListener('admin-auth-expired', handleExpired);
    window.addEventListener('admin-auth-refreshed', handleRefreshed);
    return () => {
      window.removeEventListener('admin-auth-expired', handleExpired);
      window.removeEventListener('admin-auth-refreshed', handleRefreshed);
    };
  }, []);

  const login = useCallback(async (username: string, password: string, mfaCode?: string) => {
    setUser(await authApi.login(username, password, mfaCode));
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => hasPermission(user?.role, permission),
    [user?.role]
  );

  const value = useMemo(
    () => ({ user, loading, login, logout, can }),
    [can, loading, login, logout, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

export const Can = ({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) => {
  const { can } = useAuth();
  return <>{can(permission) ? children : fallback}</>;
};
