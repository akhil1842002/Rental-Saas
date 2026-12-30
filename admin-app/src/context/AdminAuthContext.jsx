import { createContext, useContext, useEffect, useState } from 'react';
import { adminApi, emitToast, setUnauthorizedHandler } from '../api/client.js';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('admin_token');
    if (!token) {
      setLoading(false);
      return;
    }
    adminApi
      .get('/users/me')
      .then((res) => {
        if (['super_admin', 'platform_staff'].includes(res.data.user?.userType)) {
          setUser(res.data.user);
        } else {
          localStorage.removeItem('admin_token');
          localStorage.removeItem('admin_refresh_token');
        }
      })
      .catch(() => {
        localStorage.removeItem('admin_token');
        localStorage.removeItem('admin_refresh_token');
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (phoneOrEmail, password) => {
    const res = await adminApi.post('/auth/login', { phoneOrEmail, password });
    if (!['super_admin', 'platform_staff'].includes(res.data.user?.userType)) {
      throw new Error('Super Admin or Platform Staff account required');
    }
    localStorage.setItem('admin_token', res.data.accessToken);
    if (res.data.refreshToken) {
      localStorage.setItem('admin_refresh_token', res.data.refreshToken);
    }
    setUser(res.data.user);
    emitToast('success', 'Signed in successfully');
    return res.data;
  };

  const logout = () => {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_refresh_token');
    setUser(null);
  };

  return (
    <AdminAuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export const useAdminAuth = () => useContext(AdminAuthContext);

