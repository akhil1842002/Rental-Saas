import { useMemo, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { createAdminTheme } from './theme.js';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext.jsx';
import { AdminLayout } from './components/AdminLayout.jsx';
import { ApiFeedbackOverlay } from './components/ApiFeedbackOverlay.jsx';
import { AdminLoginPage } from './pages/AdminLoginPage.jsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.jsx';
import { BusinessesPage } from './pages/BusinessesPage.jsx';
import { CategoriesPage } from './pages/CategoriesPage.jsx';
import { PlansPage } from './pages/PlansPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { UsersPage } from './pages/UsersPage.jsx';
import { SubscriptionsPage } from './pages/SubscriptionsPage.jsx';
import { SubscriptionReportsPage } from './pages/SubscriptionReportsPage.jsx';
import { SupportPage } from './pages/SupportPage.jsx';
import { PlatformSettingsPage } from './pages/PlatformSettingsPage.jsx';

function AdminRoutes({ mode, onToggleMode }) {
  const { user, loading } = useAdminAuth();

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return <AdminLoginPage />;
  }

  return (
    <AdminLayout mode={mode} onToggleMode={onToggleMode}>
      <Routes>
        <Route path="/" element={<AdminDashboardPage />} />
        <Route path="/businesses" element={<BusinessesPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/subscriptions" element={<SubscriptionsPage />} />
        <Route path="/reports" element={<SubscriptionReportsPage />} />
        <Route path="/plans" element={<PlansPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/settings" element={<PlatformSettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AdminLayout>
  );
}

export default function App() {
  const [mode, setMode] = useState(() => localStorage.getItem('admin_theme_mode') || 'light');
  const theme = useMemo(() => createAdminTheme(mode), [mode]);

  const toggleMode = () => {
    const next = mode === 'light' ? 'dark' : 'light';
    setMode(next);
    localStorage.setItem('admin_theme_mode', next);
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AdminAuthProvider>
        <ApiFeedbackOverlay />
        <BrowserRouter>
          <AdminRoutes mode={mode} onToggleMode={toggleMode} />
        </BrowserRouter>
      </AdminAuthProvider>
    </ThemeProvider>
  );
}

