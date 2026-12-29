import { useCallback, useEffect, useState } from 'react';
import {
  AppBar,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Popover,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AdminPanelSettings as AdminIcon,
  Assessment as ReportsIcon,
  Business as BusinessIcon,
  Category as CategoryIcon,
  CreditCard as PlansIcon,
  DarkMode as DarkModeIcon,
  Dashboard as DashboardIcon,
  History as AuditIcon,
  LightMode as LightModeIcon,
  Logout as LogoutIcon,
  Menu as MenuIcon,
  Notifications as NotificationsIcon,
  People as UsersIcon,
  Receipt as SubscriptionsIcon,
  Settings as SettingsIcon,
  SupportAgent as SupportIcon,
} from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import { adminApi } from '../api/client.js';

const DRAWER_WIDTH = 256;

export function AdminLayout({ children, mode = 'light', onToggleMode }) {
  const { user, logout } = useAdminAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifAnchor, setNotifAnchor] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();

  const loadNotifications = useCallback(() => {
    adminApi
      .get('/admin/notifications')
      .then((res) => {
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unreadCount || 0);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    const onFocus = () => loadNotifications();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadNotifications]);

  const markAllRead = async () => {
    try {
      await adminApi.post('/admin/notifications/read-all');
      setUnreadCount(0);
      loadNotifications();
    } catch {
      loadNotifications();
    }
  };

  const handleNotifClick = async (n) => {
    if (!n.isRead) {
      await adminApi.post(`/admin/notifications/${n._id}/read`).catch(() => {});
      loadNotifications();
    }
    setNotifAnchor(null);
    if (n.type === 'refund_requested' || n.type === 'subscription_change' || n.type === 'subscription_cancelled') {
      navigate('/subscriptions');
    } else if (n.type === 'platform_bill_due') {
      navigate('/reports');
    } else if (n.type === 'business_registered') {
      navigate('/businesses');
    } else if (n.type === 'support_ticket') {
      navigate('/support');
    }
  };
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isDark = mode === 'dark';

  const allNavItems = [
    { label: 'Dashboard', path: '/', icon: <DashboardIcon />, color: '#6366F1', permission: 'platform.dashboard.view' },
    { label: 'Businesses', path: '/businesses', icon: <BusinessIcon />, color: '#0D9488', permission: 'business.view' },
    { label: 'Users', path: '/users', icon: <UsersIcon />, color: '#3B82F6', permission: 'users.view' },
    { label: 'Categories Engine', path: '/categories', icon: <CategoryIcon />, color: '#F59E0B', permission: 'category.manage' },
    { label: 'Subscriptions', path: '/subscriptions', icon: <SubscriptionsIcon />, color: '#10B981', permission: 'subscription.manage' },
    { label: 'Subscription Reports', path: '/reports', icon: <ReportsIcon />, color: '#059669', permission: 'subscription.manage' },
    { label: 'Subscription Plans', path: '/plans', icon: <PlansIcon />, color: '#8B5CF6', permission: 'subscription.manage' },
    { label: 'Support Tickets', path: '/support', icon: <SupportIcon />, color: '#EC4899', permission: 'platform.dashboard.view' },
    { label: 'Audit Logs', path: '/audit-logs', icon: <AuditIcon />, color: '#64748B', permission: 'audit.view' },
    { label: 'Platform Settings', path: '/settings', icon: <SettingsIcon />, color: '#0EA5E9', permission: 'platform.dashboard.view' },
  ];
  const isSuperAdmin = user?.userType === 'super_admin';
  const userPermissions = user?.platformPermissions || [];
  const navItems = allNavItems.filter(
    (item) => isSuperAdmin || !item.permission || userPermissions.includes(item.permission)
  );

  const drawerContent = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        bgcolor: isDark ? '#0F172A' : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
        borderRight: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: 2.5,
              bgcolor: 'rgba(99, 102, 241, 0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AdminIcon sx={{ color: '#6366F1', fontSize: 24 }} />
          </Box>
          <div>
            <Typography variant="subtitle1" fontWeight={800}>
              RentFlow Admin
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Platform Control
            </Typography>
          </div>
        </Stack>
      </Box>

      <List sx={{ flex: 1, px: 1.5, py: 2 }}>
        {navItems.map((item) => {
          const active = location.pathname === item.path;
          return (
            <ListItemButton
              key={item.path}
              onClick={() => {
                navigate(item.path);
                setMobileOpen(false);
              }}
              sx={{
                borderRadius: 2.5,
                mb: 0.6,
                bgcolor: active ? `${item.color}1A` : 'transparent',
                color: active ? (isDark ? '#FFFFFF' : item.color) : 'text.primary',
                '&:hover': {
                  bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                },
              }}
            >
              <ListItemIcon
                sx={{
                  color: item.color,
                  minWidth: 38,
                }}
              >
                {item.icon}
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                primaryTypographyProps={{
                  fontSize: 14,
                  fontWeight: active ? 700 : 500,
                }}
              />
            </ListItemButton>
          );
        })}
      </List>

      <Box sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <div>
            <Typography variant="body2" fontWeight={700}>
              {user?.name}
            </Typography>
            <Chip
              size="small"
              label={user?.userType}
              sx={{
                bgcolor: isDark ? '#1E293B' : '#EEF2FF',
                color: isDark ? '#A5B4FC' : '#4F46E5',
                mt: 0.5,
              }}
            />
          </div>
          <Tooltip title="Logout">
            <IconButton onClick={logout} color="error" size="small">
              <LogoutIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { md: `${DRAWER_WIDTH}px` },
          bgcolor: isDark ? 'rgba(17, 24, 39, 0.88)' : 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid',
          borderColor: 'divider',
          color: 'text.primary',
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <Stack direction="row" alignItems="center">
            {isMobile && (
              <IconButton edge="start" onClick={() => setMobileOpen(true)} sx={{ mr: 1 }}>
                <MenuIcon />
              </IconButton>
            )}
            <Typography variant="h6" fontWeight={700}>
              {navItems.find((n) => n.path === location.pathname)?.label || 'Super Admin'}
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1.2} alignItems="center">
            <Tooltip title="Notifications">
              <IconButton
                onClick={async (e) => {
                  setNotifAnchor(e.currentTarget);
                  if (unreadCount > 0) {
                    setUnreadCount(0);
                    await adminApi.post('/admin/notifications/read-all').catch(() => {});
                  }
                  loadNotifications();
                }}
                sx={{
                  bgcolor: isDark ? '#1E293B' : '#F1F5F9',
                  color: 'text.primary',
                  borderRadius: 2.5,
                }}
              >
                <Badge badgeContent={unreadCount} color="error">
                  <NotificationsIcon fontSize="small" />
                </Badge>
              </IconButton>
            </Tooltip>
            <Tooltip title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
              <IconButton
                onClick={onToggleMode}
                sx={{
                  bgcolor: isDark ? '#1E293B' : '#F1F5F9',
                  color: isDark ? '#FBBF24' : '#4F46E5',
                  borderRadius: 2.5,
                }}
              >
                {isDark ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
          </Stack>
        </Toolbar>
      </AppBar>

      <Popover
        open={Boolean(notifAnchor)}
        anchorEl={notifAnchor}
        onClose={() => setNotifAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { width: 360, maxHeight: 440, borderRadius: 3 } }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5 }}>
          <Typography variant="subtitle1" fontWeight={800}>
            Notifications ({unreadCount})
          </Typography>
          {unreadCount > 0 && (
            <Button size="small" onClick={markAllRead}>
              Mark all read
            </Button>
          )}
        </Stack>
        <Divider />
        <List sx={{ p: 0, maxHeight: 360, overflowY: 'auto' }}>
          {notifications.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
              No notifications yet.
            </Typography>
          ) : (
            notifications.map((n) => (
              <ListItemButton
                key={n._id}
                onClick={() => handleNotifClick(n)}
                sx={{
                  bgcolor: n.isRead ? 'transparent' : isDark ? 'rgba(99,102,241,0.12)' : 'rgba(99,102,241,0.06)',
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  alignItems: 'flex-start',
                }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Typography variant="body2" fontWeight={n.isRead ? 600 : 800}>
                        {n.title}
                      </Typography>
                      {!n.isRead && <Chip size="small" label="NEW" color="primary" sx={{ height: 18, fontSize: 10 }} />}
                    </Stack>
                  }
                  secondary={
                    <>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {n.body}
                      </Typography>
                      <Typography variant="caption" color="text.disabled">
                        {new Date(n.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Typography>
                    </>
                  }
                />
              </ListItemButton>
            ))
          )}
        </List>
      </Popover>

      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: DRAWER_WIDTH } }}
        >
          {drawerContent}
        </Drawer>
        <Drawer
          variant="permanent"
          open
          sx={{
            display: { xs: 'none', md: 'block' },
            '& .MuiDrawer-paper': { width: DRAWER_WIDTH, border: 'none' },
          }}
        >
          {drawerContent}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          overflowX: 'hidden',
          p: { xs: 1.5, sm: 3 },
          pt: { xs: 9, sm: 10 },
          width: { xs: '100%', md: `calc(100% - ${DRAWER_WIDTH}px)` },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
