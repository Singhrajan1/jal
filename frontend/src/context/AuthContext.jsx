import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('jalrakshak_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [preferredUnit, setPreferredUnit] = useState('L');
  const [organizationName, setOrganizationName] = useState('JalRakshak Smart Campus');
  const [demoStatus, setDemoStatus] = useState(null);

  const fetchDemoStatus = useCallback(async () => {
    try {
      const res = await api.get('/dashboard/data-status');
      setDemoStatus(res.data);
    } catch {
      setDemoStatus(null);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      if (res.data?.preferred_unit) setPreferredUnit(res.data.preferred_unit);
      if (res.data?.organization_name) setOrganizationName(res.data.organization_name);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('jalrakshak_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data);
      localStorage.setItem('jalrakshak_user', JSON.stringify(res.data));
      await Promise.all([fetchSettings(), fetchDemoStatus()]);
    } catch {
      localStorage.removeItem('jalrakshak_token');
      localStorage.removeItem('jalrakshak_user');
      setUser(null);
      setDemoStatus(null);
    } finally {
      setLoading(false);
    }
  }, [fetchSettings, fetchDemoStatus]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('jalrakshak_token', res.data.access_token);
    localStorage.setItem('jalrakshak_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    await Promise.all([fetchSettings(), fetchDemoStatus()]);
    return res.data.user;
  };

  const register = async (fullName, email, password) => {
    const res = await api.post('/auth/register', {
      full_name: fullName,
      email,
      password,
    });
    localStorage.setItem('jalrakshak_token', res.data.access_token);
    localStorage.setItem('jalrakshak_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    await Promise.all([fetchSettings(), fetchDemoStatus()]);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('jalrakshak_token');
    localStorage.removeItem('jalrakshak_user');
    setUser(null);
    setDemoStatus(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        preferredUnit,
        setPreferredUnit,
        organizationName,
        setOrganizationName,
        demoStatus,
        refreshDemoStatus: fetchDemoStatus,
        login,
        register,
        logout,
        refreshUser,
        refreshSettings: fetchSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
