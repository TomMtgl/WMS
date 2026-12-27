import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearAuthToken,
  fetchSessionRequest,
  getAuthToken,
  loginRequest,
  type AuthUser,
} from './api';

type AuthContextValue = {
  user: AuthUser | null;
  checking: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(() => Boolean(getAuthToken()));

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    void fetchSessionRequest()
      .then((res) => {
        if (cancelled) return;
        if (res.authenticated && res.user) {
          setUser(res.user);
        } else {
          clearAuthToken();
          setUser(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        clearAuthToken();
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onUnauth = () => setUser(null);
    window.addEventListener('wms:unauthorized', onUnauth);
    return () => window.removeEventListener('wms:unauthorized', onUnauth);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const loggedUser = await loginRequest(username, password);
    setUser(loggedUser);
  }, []);

  const logout = useCallback(() => {
    clearAuthToken();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, checking, login, logout }),
    [user, checking, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

