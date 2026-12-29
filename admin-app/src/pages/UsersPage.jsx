import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { LockReset as LockResetIcon } from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import { BulkActionBar } from '../components/BulkActionBar.jsx';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { SoftIconActions, StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

const PLATFORM_PERMISSION_OPTIONS = [
  { key: 'platform.dashboard.view', label: 'Dashboard, Support & Settings' },
  { key: 'business.view', label: 'View Businesses' },
  { key: 'business.verify', label: 'Verify & Edit Businesses' },
  { key: 'business.suspend', label: 'Suspend / Delete Businesses' },
  { key: 'users.view', label: 'View Users' },
  { key: 'users.manage', label: 'Manage Users & Reset Passwords' },
  { key: 'category.manage', label: 'Manage Categories' },
  { key: 'subscription.manage', label: 'Manage Subscriptions, Plans & Reports' },
  { key: 'audit.view', label: 'View Audit Logs' },
];

const DEFAULT_STAFF_PERMISSIONS = [
  'platform.dashboard.view',
  'business.view',
  'business.verify',
  'users.view',
];

export function UsersPage() {
  const { user: currentUser } = useAdminAuth();
  const isSuperAdmin = currentUser?.userType === 'super_admin';
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState([]);

  const [editTarget, setEditTarget] = useState(null);
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState(null);
  const [openStaff, setOpenStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    phone: '',
    password: '',
    platformPermissions: [...DEFAULT_STAFF_PERMISSIONS],
  });
  const [staffError, setStaffError] = useState('');
  const [staffSaving, setStaffSaving] = useState(false);
  const [userDetails, setUserDetails] = useState(null);
  const [detailTab, setDetailTab] = useState(0);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderDateFilter, setOrderDateFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(0);
  const [orderRowsPerPage, setOrderRowsPerPage] = useState(5);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffPage, setStaffPage] = useState(0);
  const [staffRowsPerPage, setStaffRowsPerPage] = useState(5);
  const [equipSearch, setEquipSearch] = useState('');
  const [equipCatFilter, setEquipCatFilter] = useState('all');
  const [equipPage, setEquipPage] = useState(0);
  const [equipRowsPerPage, setEquipRowsPerPage] = useState(5);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetForm, setResetForm] = useState({ password: '', reason: '' });
  const [resetError, setResetError] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  const [resetSuccess, setResetSuccess] = useState('');
  const resetTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const isValidIndianPhone = (val) => {
    let digits = String(val || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    return /^[6-9]\d{9}$/.test(digits);
  };

  const resetStaffForm = () => {
    setStaffForm({
      name: '',
      phone: '',
      password: '',
      platformPermissions: [...DEFAULT_STAFF_PERMISSIONS],
    });
    setStaffError('');
  };

  const closeStaffModal = () => {
    if (staffSaving) return;
    setOpenStaff(false);
    resetStaffForm();
  };

  const closeEditModal = () => {
    if (editSaving) return;
    setEditTarget(null);
    setEditError('');
  };

  const closeResetModal = () => {
    if (resetSaving) return;
    setResetTarget(null);
    setResetForm({ password: '', reason: '' });
    setResetError('');
  };

  const formatDaysLeft = (daysLeft) => {
    if (daysLeft === null || daysLeft === undefined) return { label: '-', color: 'default' };
    if (daysLeft < 0) return { label: `Expired ${Math.abs(daysLeft)}d ago`, color: 'error' };
    if (daysLeft === 0) return { label: 'Expires today', color: 'warning' };
    if (daysLeft <= 7) return { label: `${daysLeft}d left`, color: 'warning' };
    return { label: `${daysLeft}d left`, color: 'success' };
  };

  const openDetails = async (id) => {
    setDetailTab(0);
    setOrderSearch('');
    setOrderDateFilter('all');
    setOrderStatusFilter('all');
    setOrderPage(0);
    setStaffSearch('');
    setStaffPage(0);
    setEquipSearch('');
    setEquipCatFilter('all');
    setEquipPage(0);
    const res = await adminApi.get(`/admin/users/${id}/details`);
    setUserDetails(res.data);
  };

  const openResetModal = (u) => {
    setResetTarget(u);
    setResetForm({ password: '', reason: '' });
    setResetError('');
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (resetSaving || !resetTarget) return;
    const trimmedPassword = resetForm.password.trim();
    const trimmedReason = resetForm.reason.trim();
    if (trimmedPassword.length < 6) {
      setResetError('Password must be at least 6 characters');
      return;
    }
    if (trimmedReason.length < 3) {
      setResetError('Please enter a reason (logged in Audit Logs)');
      return;
    }
    setResetError('');
    setResetSaving(true);
    try {
      await adminApi.post(`/admin/users/${resetTarget._id}/reset-password`, {
        password: trimmedPassword,
        reason: trimmedReason,
      });
      setResetSuccess(`Password updated for ${resetTarget.name}`);
      setResetTarget(null);
      setResetForm({ password: '', reason: '' });
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setResetSuccess(''), 4000);
    } catch (err) {
      setResetError(err.response?.data?.error || 'Could not reset password');
    } finally {
      setResetSaving(false);
    }
  };

  const createStaff = async (e) => {
    e.preventDefault();
    if (staffSaving) return;
    const name = staffForm.name.trim();
    const phone = staffForm.phone.trim();
    const password = staffForm.password.trim();
    if (name.length < 2) {
      setStaffError('Staff name must be at least 2 characters');
      return;
    }
    if (!isValidIndianPhone(phone)) {
      setStaffError('Enter a valid 10-digit Indian mobile number (starts with 6-9)');
      return;
    }
    if (password.length < 6) {
      setStaffError('Password must be at least 6 characters');
      return;
    }
    setStaffError('');
    setStaffSaving(true);
    try {
      await adminApi.post('/admin/staff', {
        name,
        phone,
        password,
        platformPermissions: staffForm.platformPermissions || [],
      });
      setOpenStaff(false);
      resetStaffForm();
      load();
    } catch (err) {
      setStaffError(err.response?.data?.error || 'Could not create platform staff');
    } finally {
      setStaffSaving(false);
    }
  };

  const load = () => {
    adminApi
      .get('/admin/users', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          userType: typeFilter,
          status: statusFilter,
          search,
        },
      })
      .then((res) => {
        setUsers(res.data.users || []);
        setTotal(res.data.pagination?.total || 0);
      });
  };

  useEffect(() => {
    setSelected([]);
  }, [page, rowsPerPage, typeFilter, statusFilter, search]);

  useEffect(() => {
    load();
  }, [page, rowsPerPage, typeFilter, statusFilter, search]);

  const selectable = users.filter((u) => u.userType !== 'super_admin');

  const toggleAll = (checked) => {
    setSelected(checked ? selectable.map((u) => u._id) : []);
  };

  const toggleOne = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const setStatus = async (user, next) => {
    await adminApi.patch(`/admin/users/${user._id}/status`, { status: next });
    load();
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (editSaving || !editTarget) return;
    const name = (editTarget.name || '').trim();
    const email = (editTarget.email || '').trim();
    if (name.length < 2) {
      setEditError('Name must be at least 2 characters');
      return;
    }
    setEditError('');
    setEditSaving(true);
    try {
      await adminApi.patch(`/admin/users/${editTarget._id}`, {
        name,
        email,
      });
      setEditTarget(null);
      setEditError('');
      load();
    } catch (err) {
      setEditError(err.response?.data?.error || 'Could not update user');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async () => {
    await adminApi.delete(`/admin/users/${deleteTarget._id}`);
    setDeleteTarget(null);
    load();
  };

  const handleBulkAction = async (action) => {
    await adminApi.post('/admin/users/bulk-action', { ids: selected, action });
    setSelected([]);
    setBulkDeleteOpen(false);
    load();
  };

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                size="small"
                placeholder="Search name, phone, email..."
                value={search}
                onChange={(e) => {
                  setPage(0);
                  setSearch(e.target.value);
                }}
                sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 220 } }}
              />
              <TextField
                select
                size="small"
                label="Status"
                value={statusFilter}
                onChange={(e) => {
                  setPage(0);
                  setStatusFilter(e.target.value);
                }}
                sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 140 } }}
              >
                <MenuItem value="all">All Status</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="suspended">Suspended</MenuItem>
              </TextField>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              {['all', 'business_owner', 'business_employee', 'platform_staff', 'super_admin'].map((t) => (
                <Chip
                  key={t}
                  label={t.replace('_', ' ').toUpperCase()}
                  clickable
                  color={typeFilter === t ? 'primary' : 'default'}
                  variant={typeFilter === t ? 'filled' : 'outlined'}
                  onClick={() => {
                    setPage(0);
                    setTypeFilter(t);
                  }}
                />
              ))}
              {isSuperAdmin && (
                <Button
                  variant="contained"
                  size="small"
                  onClick={() => {
                    resetStaffForm();
                    setOpenStaff(true);
                  }}
                >
                  + Platform Staff
                </Button>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <BulkActionBar
        selectedCount={selected.length}
        onClear={() => setSelected([])}
        enableLabel="Enable Selected"
        disableLabel="Disable Selected"
        onEnable={() => handleBulkAction('activate')}
        onDisable={() => handleBulkAction('suspend')}
        onDelete={() => setBulkDeleteOpen(true)}
      />

      {resetSuccess && (
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'success.light', color: 'success.dark', fontWeight: 700, fontSize: 14 }}>
          {resetSuccess}
        </Box>
      )}

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={selectable.length > 0 && selected.length === selectable.length}
                    indeterminate={selected.length > 0 && selected.length < selectable.length}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </TableCell>
                <TableCell>Name</TableCell>
                <TableCell>Phone / Email</TableCell>
                <TableCell>Role Type</TableCell>
                <TableCell>Subscription & Expiry</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary" fontWeight={600}>
                      No data found
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                users.map((u) => {
                  const isRoot = u.userType === 'super_admin';
                  const sub = u.subscriptionSummary;
                  const daysBadge = sub ? formatDaysLeft(sub.daysLeft) : null;
                  return (
                  <TableRow key={u._id} hover selected={selected.includes(u._id)}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        disabled={isRoot}
                        checked={selected.includes(u._id)}
                        onChange={() => toggleOne(u._id)}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{u.name}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{u.phone}</Typography>
                      <Typography variant="caption" color="text.secondary">{u.email || '-'}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={u.userType} variant="outlined" />
                    </TableCell>
                    <TableCell>
                      {sub ? (
                        <Stack spacing={0.5} alignItems="flex-start">
                          <Typography variant="caption" fontWeight={700}>
                            {sub.planName} • {sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString('en-IN') : '-'}
                          </Typography>
                          <Chip size="small" label={daysBadge.label} color={daysBadge.color} variant="outlined" sx={{ height: 20, fontSize: 11 }} />
                        </Stack>
                      ) : (
                        <Typography variant="caption" color="text.secondary">-</Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusPill status={u.status} />
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                        {!isRoot && (
                          <>
                            <Tooltip title="Reset Password">
                              <IconButton size="small" onClick={() => openResetModal(u)}>
                                <LockResetIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <StatusActionButtons
                              status={u.status}
                              onSuspend={() =>
                                setStatusConfirm({
                                  user: u,
                                  next: 'suspended',
                                  title: `Suspend "${u.name}"?`,
                                  message: 'This user will not be able to log in until reactivated.',
                                  confirmText: 'Suspend User',
                                  variant: 'warning',
                                })
                              }
                              onActivate={() =>
                                setStatusConfirm({
                                  user: u,
                                  next: 'active',
                                  title: `Activate "${u.name}"?`,
                                  message: 'Restore login access for this user?',
                                  confirmText: 'Activate User',
                                  variant: 'success',
                                })
                              }
                            />
                          </>
                        )}
                        <SoftIconActions
                          onView={() => openDetails(u._id)}
                          onEdit={() => {
                            setEditError('');
                            setEditTarget({ ...u });
                          }}
                          onDelete={!isRoot ? () => setDeleteTarget(u) : undefined}
                        />
                      </Box>
                    </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <AdminPagination
          total={total}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={(p) => setPage(p)}
          onRowsPerPageChange={(val) => {
            setRowsPerPage(val);
            setPage(0);
          }}
        />
      </Card>

      <Dialog open={!!editTarget} onClose={closeEditModal} fullWidth maxWidth="xs">
        <form onSubmit={handleEditSave}>
          <DialogTitle fontWeight={800}>Edit User</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {editError && <Alert severity="error">{editError}</Alert>}
              <TextField
                required
                label="Name"
                value={editTarget?.name || ''}
                onChange={(e) => {
                  setEditError('');
                  setEditTarget({ ...editTarget, name: e.target.value });
                }}
              />
              <TextField
                label="Email"
                value={editTarget?.email || ''}
                onChange={(e) => {
                  setEditError('');
                  setEditTarget({ ...editTarget, email: e.target.value });
                }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeEditModal} variant="outlined" disabled={editSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={editSaving}>
              {editSaving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete User"
        message={`Delete user "${deleteTarget?.name}" permanently?`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        title="Bulk Delete Users"
        message={`Permanently delete ${selected.length} selected user(s)?`}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => handleBulkAction('delete')}
      />

      <ConfirmDeleteDialog
        open={!!statusConfirm}
        title={statusConfirm?.title}
        message={statusConfirm?.message}
        confirmText={statusConfirm?.confirmText}
        variant={statusConfirm?.variant}
        onClose={() => setStatusConfirm(null)}
        onConfirm={async () => {
          await setStatus(statusConfirm.user, statusConfirm.next);
          setStatusConfirm(null);
        }}
      />

      <Dialog open={openStaff} onClose={closeStaffModal} fullWidth maxWidth="xs">
        <form noValidate onSubmit={createStaff}>
          <DialogTitle fontWeight={800}>Add Platform Staff</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {staffError && <Alert severity="error">{staffError}</Alert>}
              <TextField
                required
                label="Staff Name"
                value={staffForm.name}
                onChange={(e) => {
                  setStaffError('');
                  setStaffForm({ ...staffForm, name: e.target.value });
                }}
              />
              <TextField
                required
                label="Phone"
                value={staffForm.phone}
                onChange={(e) => {
                  setStaffError('');
                  setStaffForm({ ...staffForm, phone: e.target.value });
                }}
              />
              <TextField
                required
                type="password"
                label="Password (min 6 chars)"
                value={staffForm.password}
                onChange={(e) => {
                  setStaffError('');
                  setStaffForm({ ...staffForm, password: e.target.value });
                }}
              />
              <Box>
                <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                  Platform Permissions
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {PLATFORM_PERMISSION_OPTIONS.map((perm) => {
                    const checked = (staffForm.platformPermissions || []).includes(perm.key);
                    return (
                      <Chip
                        key={perm.key}
                        size="small"
                        label={perm.label}
                        clickable
                        color={checked ? 'primary' : 'default'}
                        variant={checked ? 'filled' : 'outlined'}
                        onClick={() =>
                          setStaffForm((prev) => ({
                            ...prev,
                            platformPermissions: checked
                              ? (prev.platformPermissions || []).filter((p) => p !== perm.key)
                              : [...(prev.platformPermissions || []), perm.key],
                          }))
                        }
                      />
                    );
                  })}
                </Stack>
              </Box>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeStaffModal} variant="outlined" disabled={staffSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={staffSaving}>
              {staffSaving ? 'Creating...' : 'Create Staff'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={!!resetTarget} onClose={closeResetModal} fullWidth maxWidth="xs">
        <form noValidate onSubmit={handleResetPassword}>
          <DialogTitle fontWeight={800}>Reset Password — {resetTarget?.name}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              <Typography variant="caption" color="text.secondary">
                Phone: {resetTarget?.phone} • Every password reset is recorded in Audit Logs and notifies the user.
              </Typography>
              {resetError && <Alert severity="error">{resetError}</Alert>}
              <TextField
                required
                type="password"
                label="New Password (min 6 chars)"
                value={resetForm.password}
                onChange={(e) => {
                  setResetError('');
                  setResetForm({ ...resetForm, password: e.target.value });
                }}
              />
              <TextField
                required
                label="Reason for Password Reset *"
                placeholder="e.g. Owner/staff requested support reset"
                value={resetForm.reason}
                onChange={(e) => {
                  setResetError('');
                  setResetForm({ ...resetForm, reason: e.target.value });
                }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeResetModal} variant="outlined" disabled={resetSaving}>Cancel</Button>
            <Button type="submit" variant="contained" color="warning" disabled={resetSaving}>
              {resetSaving ? 'Updating...' : 'Update Password'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={!!userDetails}
        onClose={() => setUserDetails(null)}
        fullWidth
        maxWidth="md"
      >
        {userDetails && (
          <>
            <DialogTitle sx={{ pb: 1 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Typography variant="h6" fontWeight={800}>
                    {userDetails.user?.name}
                  </Typography>
                  <Chip
                    size="small"
                    label={userDetails.user?.userType?.replace('_', ' ').toUpperCase()}
                    color="primary"
                  />
                </Stack>
                <StatusPill status={userDetails.user?.status} />
              </Stack>
              {!['super_admin', 'platform_staff'].includes(userDetails.user?.userType) && (
                <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)} sx={{ mt: 1 }} variant="scrollable" scrollButtons="auto">
                  <Tab label="Overview & Subscription" />
                  <Tab label={`Staff (${userDetails.staffMembers?.length || 0})`} />
                  <Tab label={`Daily Orders (${userDetails.orderSummary?.todayCount || 0} today)`} />
                  <Tab label={`Equipment (${userDetails.equipment?.length || 0})`} />
                </Tabs>
              )}
            </DialogTitle>
            <DialogContent dividers>
              <Stack spacing={2.5}>
                {(['super_admin', 'platform_staff'].includes(userDetails.user?.userType) || detailTab === 0) && (
                  <>
                    <Box sx={{ p: 2, borderRadius: '10px', bgcolor: 'background.default', border: '1px solid', borderColor: 'divider' }}>
                      <Grid container spacing={2}>
                        <Grid size={{ xs: 12, sm: 4 }}>
                          <Typography variant="caption" color="text.secondary">Phone</Typography>
                          <Typography variant="body2" fontWeight={700}>{userDetails.user?.phone || '-'}</Typography>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4 }}>
                          <Typography variant="caption" color="text.secondary">Email</Typography>
                          <Typography variant="body2" fontWeight={700}>{userDetails.user?.email || '-'}</Typography>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4 }}>
                          <Typography variant="caption" color="text.secondary">Last Login</Typography>
                          <Typography variant="body2" fontWeight={700}>
                            {userDetails.user?.lastLoginAt
                              ? new Date(userDetails.user.lastLoginAt).toLocaleString('en-IN')
                              : 'Never'}
                          </Typography>
                        </Grid>
                      </Grid>
                    </Box>

                    {['super_admin', 'platform_staff'].includes(userDetails.user?.userType) ? (
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700} mb={1}>
                          Platform Access
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {userDetails.user?.userType === 'super_admin'
                            ? 'Full Super Admin Root Authority'
                            : (userDetails.user?.platformPermissions || []).join(', ') || 'Standard Platform Staff'}
                        </Typography>
                      </Box>
                    ) : (
                      <>
                        <Box>
                          <Typography variant="subtitle2" fontWeight={700} mb={1}>
                            Subscriptions & Expiry ({userDetails.subscriptions?.length || 0})
                          </Typography>
                          {(userDetails.subscriptions || []).length === 0 ? (
                            <Typography variant="body2" color="text.secondary">No active subscription found.</Typography>
                          ) : (
                            <Stack spacing={1}>
                              {userDetails.subscriptions.map((sub) => {
                                const badge = formatDaysLeft(sub.daysLeft);
                                return (
                                  <Box key={sub._id} sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}>
                                    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                      <Typography fontWeight={700}>
                                        {sub.planId?.name || (sub.status === 'trialing' ? 'Free Trial' : 'Subscription')}
                                      </Typography>
                                      <Stack direction="row" spacing={1} alignItems="center">
                                        <Chip size="small" label={badge.label} color={badge.color} />
                                        <StatusPill status={sub.status} />
                                      </Stack>
                                    </Stack>
                                    <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                      Expiry Date: {sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString('en-IN') : '-'}
                                      {(sub.amountPaise || sub.planId?.monthlyPricePaise)
                                        ? ` • ₹${Math.round((sub.amountPaise || sub.planId?.monthlyPricePaise || 0) / 100)}`
                                        : ''}
                                    </Typography>
                                  </Box>
                                );
                              })}
                            </Stack>
                          )}
                        </Box>

                        <Box>
                          <Typography variant="subtitle2" fontWeight={700} mb={1}>
                            Associated Businesses ({userDetails.memberships?.length || 0})
                          </Typography>
                          <Stack spacing={1}>
                            {(userDetails.memberships || []).map((m) => (
                              <Box
                                key={m._id}
                                sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}
                              >
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Typography fontWeight={700}>{m.businessId?.name || 'Business'}</Typography>
                                  <StatusPill status={m.businessId?.status || 'active'} />
                                </Stack>
                                <Typography variant="caption" color="text.secondary">
                                  {m.isOwner ? 'Business Owner' : 'Employee'} • {m.businessId?.town || '-'}
                                  {m.businessId?.district ? `, ${m.businessId.district}` : ''} • Primary Category:{' '}
                                  {userDetails.categoryMap?.[m.businessId?.primaryCategorySlug]?.name ||
                                    m.businessId?.primaryCategorySlug ||
                                    '-'}
                                </Typography>
                              </Box>
                            ))}
                          </Stack>
                        </Box>
                      </>
                    )}
                  </>
                )}

                {!['super_admin', 'platform_staff'].includes(userDetails.user?.userType) && detailTab === 1 && (() => {
                  const allStaff = userDetails.staffMembers || [];
                  const filteredStaff = allStaff.filter((sm) => {
                    if (!staffSearch.trim()) return true;
                    const q = staffSearch.toLowerCase();
                    const roles = (sm.roleIds || []).map((r) => r.name).join(' ').toLowerCase();
                    return (
                      (sm.userId?.name || '').toLowerCase().includes(q) ||
                      (sm.userId?.phone || '').toLowerCase().includes(q) ||
                      roles.includes(q)
                    );
                  });
                  const pagedStaff = filteredStaff.slice(
                    staffPage * staffRowsPerPage,
                    staffPage * staffRowsPerPage + staffRowsPerPage
                  );
                  return (
                    <Stack spacing={1.5}>
                      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} alignItems={{ sm: 'center' }}>
                        <Typography variant="subtitle2" fontWeight={700}>
                          Business Staff & Team Members ({filteredStaff.length})
                        </Typography>
                        <TextField
                          size="small"
                          placeholder="Search staff name, phone, role..."
                          value={staffSearch}
                          onChange={(e) => {
                            setStaffPage(0);
                            setStaffSearch(e.target.value);
                          }}
                          sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 230 } }}
                        />
                      </Stack>
                      {pagedStaff.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                          No staff members found.
                        </Typography>
                      ) : (
                        <Stack spacing={1.2}>
                          {pagedStaff.map((sm) => (
                            <Box key={sm._id} sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                <Box>
                                  <Typography variant="body2" fontWeight={800}>
                                    {sm.userId?.name || '-'} {sm.isOwner ? '(Owner)' : ''}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {sm.userId?.phone || '-'} • {sm.userId?.email || '-'} • Role: {sm.isOwner ? 'Owner' : (sm.roleIds || []).map((r) => r.name).filter(Boolean).join(', ') || 'Staff'}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary" display="block">
                                    Last Login: {sm.userId?.lastLoginAt ? new Date(sm.userId.lastLoginAt).toLocaleString('en-IN') : 'Never'}
                                  </Typography>
                                </Box>
                                <Stack direction="row" spacing={1} alignItems="center">
                                  {sm.userId && sm.userId.userType !== 'super_admin' && (
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      startIcon={<LockResetIcon />}
                                      onClick={() => openResetModal(sm.userId)}
                                    >
                                      Reset Password
                                    </Button>
                                  )}
                                  <StatusPill status={sm.userId?.status || 'active'} />
                                </Stack>
                              </Stack>
                            </Box>
                          ))}
                        </Stack>
                      )}
                      {filteredStaff.length > 0 && (
                        <AdminPagination
                          total={filteredStaff.length}
                          page={staffPage}
                          rowsPerPage={staffRowsPerPage}
                          rowsPerPageOptions={[5, 10, 25]}
                          onPageChange={(p) => setStaffPage(p)}
                          onRowsPerPageChange={(v) => {
                            setStaffRowsPerPage(v);
                            setStaffPage(0);
                          }}
                        />
                      )}
                    </Stack>
                  );
                })()}

                {!['super_admin', 'platform_staff'].includes(userDetails.user?.userType) && detailTab === 2 && (() => {
                  const now = new Date();
                  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                  const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
                  const startOf7d = new Date(startOfToday.getTime() - 7 * 86400000);
                  const startOf30d = new Date(startOfToday.getTime() - 30 * 86400000);

                  const allOrders = userDetails.recentBookings || [];
                  const filteredOrders = allOrders.filter((b) => {
                    const created = new Date(b.createdAt);
                    if (orderDateFilter === 'today' && created < startOfToday) return false;
                    if (orderDateFilter === 'yesterday' && (created < startOfYesterday || created >= startOfToday)) return false;
                    if (orderDateFilter === '7d' && created < startOf7d) return false;
                    if (orderDateFilter === '30d' && created < startOf30d) return false;
                    if (orderStatusFilter !== 'all' && b.status !== orderStatusFilter) return false;
                    if (orderSearch.trim()) {
                      const q = orderSearch.toLowerCase();
                      const itemsStr = (b.items || []).map((i) => i.equipmentName || i.nameSnapshot || '').join(' ').toLowerCase();
                      const match =
                        (b.bookingNumber || '').toLowerCase().includes(q) ||
                        (b.customerId?.name || b.customerName || '').toLowerCase().includes(q) ||
                        (b.customerId?.phone || b.customerPhone || '').toLowerCase().includes(q) ||
                        itemsStr.includes(q);
                      if (!match) return false;
                    }
                    return true;
                  });
                  const pagedOrders = filteredOrders.slice(
                    orderPage * orderRowsPerPage,
                    orderPage * orderRowsPerPage + orderRowsPerPage
                  );

                  return (
                    <Stack spacing={2}>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Today's Orders</Typography><Typography variant="h6" fontWeight={800}>{userDetails.orderSummary?.todayCount ?? 0}</Typography></CardContent></Card>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Today's Revenue</Typography><Typography variant="h6" fontWeight={800}>₹{Math.round((userDetails.orderSummary?.todayRevenuePaise || 0) / 100)}</Typography></CardContent></Card>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Active Orders</Typography><Typography variant="h6" fontWeight={800}>{userDetails.orderSummary?.activeCount ?? 0}</Typography></CardContent></Card>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Pending Balance</Typography><Typography variant="h6" fontWeight={800}>₹{Math.round((userDetails.orderSummary?.pendingPaise || 0) / 100)}</Typography></CardContent></Card>
                        </Grid>
                      </Grid>

                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.2} flexWrap="wrap" useFlexGap>
                        <TextField
                          size="small"
                          placeholder="Search order, customer, item..."
                          value={orderSearch}
                          onChange={(e) => {
                            setOrderPage(0);
                            setOrderSearch(e.target.value);
                          }}
                          sx={{ flex: 1, minWidth: { xs: '100%', sm: 180 } }}
                        />
                        <TextField
                          select
                          size="small"
                          label="Date"
                          value={orderDateFilter}
                          onChange={(e) => {
                            setOrderPage(0);
                            setOrderDateFilter(e.target.value);
                          }}
                          sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 130 } }}
                        >
                          <MenuItem value="all">All Dates</MenuItem>
                          <MenuItem value="today">Today</MenuItem>
                          <MenuItem value="yesterday">Yesterday</MenuItem>
                          <MenuItem value="7d">Last 7 Days</MenuItem>
                          <MenuItem value="30d">Last 30 Days</MenuItem>
                        </TextField>
                        <TextField
                          select
                          size="small"
                          label="Status"
                          value={orderStatusFilter}
                          onChange={(e) => {
                            setOrderPage(0);
                            setOrderStatusFilter(e.target.value);
                          }}
                          sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 140 } }}
                        >
                          <MenuItem value="all">All Status</MenuItem>
                          <MenuItem value="quotation">Quotation</MenuItem>
                          <MenuItem value="confirmed">Confirmed</MenuItem>
                          <MenuItem value="dispatched">Dispatched</MenuItem>
                          <MenuItem value="active">Active</MenuItem>
                          <MenuItem value="returned">Returned</MenuItem>
                          <MenuItem value="completed">Completed</MenuItem>
                          <MenuItem value="cancelled">Cancelled</MenuItem>
                        </TextField>
                      </Stack>

                      <Typography variant="subtitle2" fontWeight={700}>
                        Orders / Bookings ({filteredOrders.length})
                      </Typography>
                      {pagedOrders.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                          No matching orders found.
                        </Typography>
                      ) : (
                        <Stack spacing={1.2}>
                          {pagedOrders.map((b) => (
                            <Box key={b._id} sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                <Typography variant="body2" fontWeight={800}>
                                  {b.bookingNumber || 'Order'} • {b.customerId?.name || b.customerName || 'Customer'} ({b.customerId?.phone || b.customerPhone || '-'})
                                </Typography>
                                <Stack direction="row" spacing={0.75}>
                                  <Chip size="small" label={b.status} color={b.status === 'cancelled' ? 'error' : b.status === 'completed' ? 'success' : 'primary'} variant="outlined" />
                                  <Chip size="small" label={`₹${Math.round((b.pricing?.totalAmountPaise || 0) / 100)}`} />
                                </Stack>
                              </Stack>
                              <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                Created: {new Date(b.createdAt).toLocaleString('en-IN')} • Paid: ₹{Math.round((b.pricing?.paidAmountPaise || 0) / 100)} • Items: {(b.items || []).map((i) => i.equipmentName || i.nameSnapshot).filter(Boolean).join(', ') || '-'}
                              </Typography>
                            </Box>
                          ))}
                        </Stack>
                      )}
                      {filteredOrders.length > 0 && (
                        <AdminPagination
                          total={filteredOrders.length}
                          page={orderPage}
                          rowsPerPage={orderRowsPerPage}
                          rowsPerPageOptions={[5, 10, 25]}
                          onPageChange={(p) => setOrderPage(p)}
                          onRowsPerPageChange={(v) => {
                            setOrderRowsPerPage(v);
                            setOrderPage(0);
                          }}
                        />
                      )}
                    </Stack>
                  );
                })()}

                {!['super_admin', 'platform_staff'].includes(userDetails.user?.userType) && detailTab === 3 && (() => {
                  const allEquip = userDetails.equipment || [];
                  const usedSlugs = [...new Set(allEquip.map((e) => e.categorySlug))];
                  const filteredEquip = allEquip.filter((eq) => {
                    if (equipCatFilter !== 'all' && eq.categorySlug !== equipCatFilter) return false;
                    if (equipSearch.trim() && !(eq.name || '').toLowerCase().includes(equipSearch.toLowerCase())) return false;
                    return true;
                  });
                  const pagedEquip = filteredEquip.slice(
                    equipPage * equipRowsPerPage,
                    equipPage * equipRowsPerPage + equipRowsPerPage
                  );

                  return (
                  <>
                    {(userDetails.branches || []).length > 0 && (
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700} mb={1}>
                          Branches / Yards ({userDetails.branches.length})
                        </Typography>
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                          {userDetails.branches.map((br) => (
                            <Chip
                              key={br._id}
                              size="small"
                              variant="outlined"
                              label={`${br.name}${br.town ? ` (${br.town})` : ''}`}
                            />
                          ))}
                        </Stack>
                      </Box>
                    )}

                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} mb={1}>
                        Categories Used
                      </Typography>
                      {!usedSlugs.length ? (
                        <Typography variant="body2" color="text.secondary">No equipment categories added yet.</Typography>
                      ) : (
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                          {usedSlugs.map((slug) => (
                            <Chip
                              key={slug}
                              size="small"
                              color="secondary"
                              variant="outlined"
                              label={userDetails.categoryMap?.[slug]?.name || slug}
                            />
                          ))}
                        </Stack>
                      )}
                    </Box>

                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.2}>
                      <TextField
                        size="small"
                        placeholder="Search equipment name..."
                        value={equipSearch}
                        onChange={(e) => {
                          setEquipPage(0);
                          setEquipSearch(e.target.value);
                        }}
                        sx={{ flex: 1 }}
                      />
                      <TextField
                        select
                        size="small"
                        label="Category"
                        value={equipCatFilter}
                        onChange={(e) => {
                          setEquipPage(0);
                          setEquipCatFilter(e.target.value);
                        }}
                        sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 180 } }}
                      >
                        <MenuItem value="all">All Categories</MenuItem>
                        {usedSlugs.map((slug) => (
                          <MenuItem key={slug} value={slug}>
                            {userDetails.categoryMap?.[slug]?.name || slug}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Stack>

                    <Box>
                      <Typography variant="subtitle2" fontWeight={700} mb={1}>
                        Equipment, Category Fields & Custom Fields ({filteredEquip.length})
                      </Typography>
                      {pagedEquip.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                          No equipment found.
                        </Typography>
                      ) : (
                        <Stack spacing={1.5}>
                          {pagedEquip.map((eq) => {
                            const catInfo = userDetails.categoryMap?.[eq.categorySlug];
                            const attrEntries = Object.entries(eq.attributes || {});
                            const customFields = eq.customFields || [];
                            return (
                              <Box
                                key={eq._id}
                                sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}
                              >
                                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                  <Typography variant="body2" fontWeight={800}>
                                    {eq.name}
                                  </Typography>
                                  <Stack direction="row" spacing={0.75}>
                                    <Chip size="small" label={catInfo?.name || eq.categorySlug} color="primary" variant="outlined" />
                                    {eq.branchId?.name && (
                                      <Chip size="small" label={`Branch: ${eq.branchId.name}`} variant="outlined" />
                                    )}
                                  </Stack>
                                </Stack>
                                <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                  Tracking: {eq.trackingType} • Qty: {eq.totalQuantity ?? 1} • Daily Rate: ₹
                                  {Math.round((eq.rates?.dailyPaise || 0) / 100)}
                                </Typography>

                                {attrEntries.length > 0 && (
                                  <Box mt={1}>
                                    <Typography variant="caption" fontWeight={700} color="text.secondary">
                                      Category Fields:
                                    </Typography>
                                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap mt={0.5}>
                                      {attrEntries.map(([k, v]) => {
                                        const meta = catInfo?.attributes?.[k];
                                        const valStr = Array.isArray(v)
                                          ? v.join(', ')
                                          : typeof v === 'boolean'
                                          ? v ? 'Yes' : 'No'
                                          : `${v}${meta?.unit ? ` ${meta.unit}` : ''}`;
                                        return (
                                          <Chip
                                            key={k}
                                            size="small"
                                            label={`${meta?.label || k}: ${valStr}`}
                                          />
                                        );
                                      })}
                                    </Stack>
                                  </Box>
                                )}

                                {customFields.length > 0 && (
                                  <Box mt={1}>
                                    <Typography variant="caption" fontWeight={700} color="primary.main">
                                      Owner Additional Fields:
                                    </Typography>
                                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap mt={0.5}>
                                      {customFields.map((cf, idx) => (
                                        <Chip
                                          key={cf.key || idx}
                                          size="small"
                                          color="primary"
                                          variant="outlined"
                                          label={`${cf.label}: ${String(cf.value)}`}
                                        />
                                      ))}
                                    </Stack>
                                  </Box>
                                )}
                              </Box>
                            );
                          })}
                        </Stack>
                      )}
                    </Box>
                    {filteredEquip.length > 0 && (
                      <AdminPagination
                        total={filteredEquip.length}
                        page={equipPage}
                        rowsPerPage={equipRowsPerPage}
                        rowsPerPageOptions={[5, 10, 25]}
                        onPageChange={(p) => setEquipPage(p)}
                        onRowsPerPageChange={(v) => {
                          setEquipRowsPerPage(v);
                          setEquipPage(0);
                        }}
                      />
                    )}
                  </>
                  );
                })()}
              </Stack>
            </DialogContent>
            <DialogActions sx={{ p: 2 }}>
              <Button onClick={() => setUserDetails(null)} variant="contained">
                Close
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Stack>
  );
}
