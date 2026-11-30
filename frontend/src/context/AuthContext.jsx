import { createContext, useContext, useEffect, useState } from 'react';
import apiClient from '../api/client';
import { encryptPasswordForAuth } from '../utils/crypto';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('hd_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('hd_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('hd_token')));
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem('hd_token');
      localStorage.removeItem('hd_user');
      setToken(null);
      setUser(null);
      setSessionExpiredNotice(true);
    };
    window.addEventListener('hd:session-expired', onExpired);
    return () => window.removeEventListener('hd:session-expired', onExpired);
  }, []);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await apiClient.get('/auth/me');
        if (active) {
          setUser(res.data);
          localStorage.setItem('hd_user', JSON.stringify(res.data));
        }
      } catch {
        if (active) {
          localStorage.removeItem('hd_token');
          localStorage.removeItem('hd_user');
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [token]);

  const persistAuthSession = (jwt, customer) => {
    localStorage.setItem('hd_token', jwt);
    localStorage.setItem('hd_user', JSON.stringify(customer));
    setSessionExpiredNotice(false);
    setToken(jwt);
    setUser(customer);
    return customer;
  };

  const login = async (email, password) => {
    const encryptedPassword = encryptPasswordForAuth(password);
    const response = await apiClient.post('/auth/login', {
      email,
      password: encryptedPassword,
    });
    const { token: jwt, customer } = response.data;
    return persistAuthSession(jwt, customer);
  };

  const logout = () => {
    localStorage.removeItem('hd_token');
    localStorage.removeItem('hd_user');
    setSessionExpiredNotice(false);
    setToken(null);
    setUser(null);
  };

  const clearSessionExpiredNotice = () => setSessionExpiredNotice(false);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        sessionExpiredNotice,
        clearSessionExpiredNotice,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
