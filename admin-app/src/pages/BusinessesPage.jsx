import { useEffect, useState } from 'react';
import {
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
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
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
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  VisibilityOutlined as ViewIcon,
} from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { BulkActionBar } from '../components/BulkActionBar.jsx';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { SoftIconActions, StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

export function BusinessesPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [businesses, setBusinesses] = useState([]);
  const [summary, setSummary] = useState({ activeCount: 0, pendingCount: 0, suspendedCount: 0 });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);

  const [editTarget, setEditTarget] = useState(null);
  const [editErrors, setEditErrors] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState(null);
  const [detailsData, setDetailsData] = useState(null);
  const [detailTab, setDetailTab] = useState(0);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderDateFilter, setOrderDateFilter] = useState('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(0);
  const [orderRowsPerPage, setOrderRowsPerPage] = useState(5);
  const [equipSearch, setEquipSearch] = useState('');
  const [equipCatFilter, setEquipCatFilter] = useState('all');
  const [equipPage, setEquipPage] = useState(0);
  const [equipRowsPerPage, setEquipRowsPerPage] = useState(5);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffPage, setStaffPage] = useState(0);
  const [staffRowsPerPage, setStaffRowsPerPage] = useState(5);
  const [categories, setCategories] = useState([]);
  const [plans, setPlans] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [createErrors, setCreateErrors] = useState({});
  const [createForm, setCreateForm] = useState({
    businessName: '',
    ownerName: '',
    phone: '',
    password: '',
    primaryCategorySlug: 'construction-equipment',
    planId: '',
    town: '',
    district: 'Kanyakumari',
  });
  const [openAddEquip, setOpenAddEquip] = useState(false);
  const [equipForm, setEquipForm] = useState({
    categorySlug: '',
    subcategorySlug: '',
    branchId: '',
    attributes: {},
    customFields: [],
  });
  const [newCustomField, setNewCustomField] = useState({ label: '', value: '' });
  const [equipError, setEquipError] = useState('');
  const [equipSuccess, setEquipSuccess] = useState('');
  const [equipDeleteTarget, setEquipDeleteTarget] = useState(null);
  const [equipDeleteError, setEquipDeleteError] = useState('');
  const [openAddStaff, setOpenAddStaff] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [staffDeleteTarget, setStaffDeleteTarget] = useState(null);
  const [editingEquipId, setEditingEquipId] = useState(null);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchErr, setBranchErr] = useState('');
  const [branchDeleteTarget, setBranchDeleteTarget] = useState(null);
  const [branchForm, setBranchForm] = useState({
    _editId: null,
    name: '',
    phone: '',
    town: '',
    district: '',
    address: '',
    isMain: false,
  });
  const [bizStaffForm, setBizStaffForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    roleKey: 'staff',
    roleIds: [],
    status: 'active',
    canLogin: true,
    excludeFromBookingStaff: false,
  });
  const [bizStaffError, setBizStaffError] = useState('');
  const [openBulkImport, setOpenBulkImport] = useState(false);
  const [bulkCatSlug, setBulkCatSlug] = useState('');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkError, setBulkError] = useState('');

  useEffect(() => {
    adminApi.get('/admin/categories', { params: { limit: 100 } }).then((r) => setCategories(r.data.categories || []));
    adminApi.get('/admin/plans').then((r) => {
      const pList = r.data.plans || [];
      setPlans(pList);
      if (pList[0]) setCreateForm((f) => ({ ...f, planId: pList[0]._id }));
    });
  }, []);

  const refreshDetails = async (bizId, resetTab = false) => {
    if (resetTab) {
      setDetailTab(0);
      setOrderSearch('');
      setOrderDateFilter('all');
      setOrderStatusFilter('all');
      setOrderPage(0);
      setEquipSearch('');
      setEquipCatFilter('all');
      setEquipPage(0);
      setStaffSearch('');
      setStaffPage(0);
    }
    const res = await adminApi.get(`/admin/businesses/${bizId}/details`);
    setDetailsData(res.data);
  };

  const handleOpenAddEquip = () => {
    const defaultCat = detailsData?.business?.primaryCategorySlug || categories[0]?.slug || '';
    setEditingEquipId(null);
    setEquipForm({
      categorySlug: defaultCat,
      subcategorySlug: '',
      branchId: detailsData?.branches?.[0]?._id || '',
      attributes: {},
      customFields: [],
    });
    setNewCustomField({ label: '', value: '' });
    setEquipError('');
    setEquipSuccess('');
    setOpenAddEquip(true);
  };

  const handleOpenEditEquip = (eq) => {
    setEditingEquipId(eq._id);
    const attrs = { ...(eq.attributes || {}) };
    if (!attrs.equipmentName && eq.name) attrs.equipmentName = eq.name;
    if (!attrs.dailyRate && eq.rates?.dailyPaise > 0) attrs.dailyRate = String(Math.round(eq.rates.dailyPaise / 100));
    if (!attrs.hourlyRate && eq.rates?.hourlyPaise > 0) attrs.hourlyRate = String(Math.round(eq.rates.hourlyPaise / 100));
    if (!attrs.weeklyRate && eq.rates?.weeklyPaise > 0) attrs.weeklyRate = String(Math.round(eq.rates.weeklyPaise / 100));
    if (!attrs.monthlyRate && eq.rates?.monthlyPaise > 0) attrs.monthlyRate = String(Math.round(eq.rates.monthlyPaise / 100));
    if (!attrs.customRate && eq.rates?.customPaise > 0) attrs.customRate = String(Math.round(eq.rates.customPaise / 100));
    setEquipForm({
      categorySlug: eq.categorySlug,
      subcategorySlug: eq.subcategorySlug || '',
      branchId: eq.branchId?._id || eq.branchId || '',
      defaultUnit: eq.defaultUnit || 'day',
      attributes: attrs,
      customFields: Array.isArray(eq.customFields) ? eq.customFields.map((f) => ({ ...f })) : [],
    });
    setNewCustomField({ label: '', value: '' });
    setEquipError('');
    setEquipSuccess('');
    setOpenAddEquip(true);
  };

  const handleAddBusinessEquipment = async (e, keepOpen = false) => {
    e?.preventDefault?.();
    setEquipError('');
    setEquipSuccess('');
    try {
      if (editingEquipId) {
        await adminApi.patch(
          `/admin/businesses/${detailsData.business._id}/equipment/${editingEquipId}`,
          equipForm
        );
        await refreshDetails(detailsData.business._id);
        load();
        setEditingEquipId(null);
        setOpenAddEquip(false);
        return;
      }
      await adminApi.post(`/admin/businesses/${detailsData.business._id}/equipment`, equipForm);
      await refreshDetails(detailsData.business._id);
      load();
      if (keepOpen) {
        setEquipForm((prev) => ({
          ...prev,
          subcategorySlug: '',
          attributes: {},
          customFields: [],
        }));
        setNewCustomField({ label: '', value: '' });
        setEquipSuccess('Equipment saved! Ready to add another in this category.');
      } else {
        setOpenAddEquip(false);
      }
    } catch (err) {
      setEquipError(err.response?.data?.error || 'Failed to add equipment');
    }
  };

  const handleDeleteBusinessEquipment = async () => {
    if (!equipDeleteTarget || !detailsData?.business?._id) return;
    setEquipDeleteError('');
    try {
      await adminApi.delete(
        `/admin/businesses/${detailsData.business._id}/equipment/${equipDeleteTarget._id}`
      );
      setEquipDeleteTarget(null);
      await refreshDetails(detailsData.business._id);
      load();
    } catch (err) {
      setEquipDeleteTarget(null);
      setEquipDeleteError(err.response?.data?.error || 'Could not delete equipment');
    }
  };

  const handleOpenBulkImport = () => {
    const defaultCat = detailsData?.business?.primaryCategorySlug || categories[0]?.slug || '';
    setBulkCatSlug(defaultCat);
    setBulkCsvText('');
    setBulkResult(null);
    setBulkError('');
    setOpenBulkImport(true);
  };

  const handleDownloadTemplate = async () => {
    if (!bulkCatSlug) return;
    const res = await adminApi.get(`/admin/categories/${bulkCatSlug}/template`);
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.data.filename || `${bulkCatSlug}-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkImportSubmit = async (e) => {
    e.preventDefault();
    setBulkError('');
    setBulkResult(null);
    if (!bulkCatSlug || !bulkCsvText.trim()) {
      setBulkError('Please select a category and upload or paste CSV data');
      return;
    }
    try {
      const res = await adminApi.post(`/admin/businesses/${detailsData.business._id}/equipment/bulk-import`, {
        categorySlug: bulkCatSlug,
        csvText: bulkCsvText,
      });
      setBulkResult(res.data);
      await refreshDetails(detailsData.business._id);
      load();
    } catch (err) {
      setBulkError(err.response?.data?.error || 'Bulk import failed');
    }
  };

  const isValidIndianPhone = (val) => {
    let digits = String(val || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    return /^[6-9]\d{9}$/.test(digits);
  };

  const handleSaveBranch = async (e) => {
    e.preventDefault();
    setBranchErr('');
    if (!branchForm.name.trim() || branchForm.name.trim().length < 2) {
      setBranchErr('Branch name is required (min 2 chars)');
      return;
    }
    if (branchForm.phone.trim() && !isValidIndianPhone(branchForm.phone)) {
      setBranchErr('Enter a valid 10-digit Indian mobile number (starts with 6-9)');
      return;
    }
    try {
      const payload = {
        name: branchForm.name.trim(),
        phone: branchForm.phone.trim(),
        town: branchForm.town.trim(),
        district: branchForm.district.trim(),
        address: branchForm.address.trim(),
        isMain: !!branchForm.isMain,
      };
      if (branchForm._editId) {
        await adminApi.patch(`/admin/businesses/${detailsData.business._id}/branches/${branchForm._editId}`, payload);
      } else {
        await adminApi.post(`/admin/businesses/${detailsData.business._id}/branches`, payload);
      }
      setBranchModalOpen(false);
      await refreshDetails(detailsData.business._id);
    } catch (err) {
      setBranchErr(err.response?.data?.error || 'Could not save branch');
    }
  };

  const handleAddBusinessStaff = async (e) => {
    e.preventDefault();
    setBizStaffError('');
    if (!bizStaffForm.name.trim() || !isValidIndianPhone(bizStaffForm.phone)) {
      setBizStaffError('Name and valid 10-digit Indian phone (starts with 6-9) are required');
      return;
    }
    if (!editingStaffId && bizStaffForm.password.length < 6) {
      setBizStaffError('Password (min 6 chars) is required for new staff');
      return;
    }
    if (editingStaffId && bizStaffForm.password && bizStaffForm.password.length < 6) {
      setBizStaffError('New password must be at least 6 characters');
      return;
    }
    try {
      if (editingStaffId) {
        await adminApi.patch(`/admin/businesses/${detailsData.business._id}/staff/${editingStaffId}`, {
          name: bizStaffForm.name.trim(),
          phone: bizStaffForm.phone.trim(),
          email: bizStaffForm.email.trim(),
          ...(bizStaffForm.password ? { password: bizStaffForm.password } : {}),
          canLogin: bizStaffForm.canLogin !== false,
          excludeFromBookingStaff: !!bizStaffForm.excludeFromBookingStaff,
          status: bizStaffForm.status || 'active',
          roleIds: bizStaffForm.roleIds || [],
        });
      } else {
        await adminApi.post(`/admin/businesses/${detailsData.business._id}/staff`, bizStaffForm);
      }
      setOpenAddStaff(false);
      setEditingStaffId(null);
      setBizStaffForm({
        name: '',
        phone: '',
        email: '',
        password: '',
        roleKey: 'staff',
        roleIds: [],
        status: 'active',
        canLogin: true,
        excludeFromBookingStaff: false,
      });
      await refreshDetails(detailsData.business._id);
    } catch (err) {
      setBizStaffError(err.response?.data?.error || 'Failed to save staff');
    }
  };

  const handleCreateBusiness = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!createForm.businessName.trim()) errs.businessName = 'Business name is compulsory';
    if (!createForm.ownerName.trim()) errs.ownerName = 'Owner name is compulsory';
    if (!isValidIndianPhone(createForm.phone)) errs.phone = 'Enter valid 10-digit Indian mobile (starts with 6-9)';
    if (!createForm.password.trim() || createForm.password.trim().length < 6) errs.password = 'App password (min 6 chars) is compulsory';
    setCreateErrors(errs);
    if (Object.keys(errs).length) return;

    await adminApi.post('/admin/businesses', createForm);
    setOpenCreate(false);
    setCreateForm({
      businessName: '',
      ownerName: '',
      phone: '',
      password: '',
      primaryCategorySlug: categories[0]?.slug || 'construction-equipment',
      planId: plans[0]?._id || '',
      town: '',
      district: 'Kanyakumari',
    });
    load();
  };

  const openDetails = async (id) => {
    const res = await adminApi.get(`/admin/businesses/${id}/details`);
    setDetailsData(res.data);
  };

  const load = () => {
    adminApi
      .get('/admin/businesses', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          status: statusFilter,
          category: categoryFilter,
          search,
        },
      })
      .then((res) => {
        setBusinesses(res.data.businesses || []);
        setSummary(res.data.summary || { activeCount: 0, pendingCount: 0, suspendedCount: 0 });
        setTotal(res.data.pagination?.total || 0);
      });
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [page, rowsPerPage, statusFilter, categoryFilter, search]);

  const toggleAll = (checked) => {
    setSelected(checked ? businesses.map((b) => b._id) : []);
  };

  const toggleOne = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const updateStatus = async (id, status, reason = '') => {
    await adminApi.post(`/admin/businesses/${id}/status`, { status, reason });
    load();
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!editTarget?.name?.trim()) errs.name = 'Business name is compulsory';
    if (!isValidIndianPhone(editTarget?.phone)) errs.phone = 'Enter valid 10-digit Indian mobile (starts with 6-9)';
    setEditErrors(errs);
    if (Object.keys(errs).length) return;
    await adminApi.patch(`/admin/businesses/${editTarget._id}`, {
      name: editTarget.name,
      phone: editTarget.phone,
      email: editTarget.email || '',
      gstin: (editTarget.gstin || '').toUpperCase(),
      town: editTarget.town,
      district: editTarget.district,
      primaryCategorySlug: editTarget.primaryCategorySlug,
    });
    if (editTarget.newPassword && editTarget.newPassword.length >= 6) {
      await adminApi.post(`/admin/businesses/${editTarget._id}/reset-password`, {
        password: editTarget.newPassword,
      });
    }
    setEditTarget(null);
    load();
  };

  const handleDelete = async () => {
    await adminApi.delete(`/admin/businesses/${deleteTarget._id}`);
    setDeleteTarget(null);
    load();
  };

  const handleBulkAction = async (action) => {
    await adminApi.post('/admin/businesses/bulk-action', { ids: selected, action });
    setSelected([]);
    setBulkDeleteOpen(false);
    load();
  };

  const activeCount = summary.activeCount ?? 0;
  const pendingCount = summary.pendingCount ?? 0;
  const suspendedCount = summary.suspendedCount ?? 0;

  return (
    <Stack spacing={2.5}>
      <Grid container spacing={2}>
        {[
          { label: 'Shown Results', value: total, color: '#4F46E5' },
          { label: 'Active Businesses', value: activeCount, color: '#16A34A' },
          { label: 'Pending Approval', value: pendingCount, color: '#D97706' },
          { label: 'Suspended', value: suspendedCount, color: '#DC2626' },
        ].map((item) => (
          <Grid key={item.label} size={{ xs: 6, md: 3 }}>
            <Card>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  {item.label}
                </Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: item.color, mt: 0.3 }}>
                  {item.value}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card>
        <CardContent sx={{ p: 2 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                size="small"
                placeholder="Search business, phone, town..."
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
                label="Category"
                value={categoryFilter}
                onChange={(e) => {
                  setPage(0);
                  setCategoryFilter(e.target.value);
                }}
                sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 170 } }}
              >
                <MenuItem value="all">All Categories</MenuItem>
                <MenuItem value="construction-equipment">Construction</MenuItem>
                <MenuItem value="tools-machinery">Tools & Machinery</MenuItem>
                <MenuItem value="event-function">Event & Function</MenuItem>
                <MenuItem value="agricultural-equipment">Agricultural</MenuItem>
              </TextField>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              {['all', 'active', 'pending', 'suspended'].map((st) => (
                <Chip
                  key={st}
                  label={st.toUpperCase()}
                  clickable
                  color={statusFilter === st ? 'primary' : 'default'}
                  variant={statusFilter === st ? 'filled' : 'outlined'}
                  onClick={() => {
                    setPage(0);
                    setStatusFilter(st);
                  }}
                />
              ))}
              <Button
                variant="outlined"
                onClick={() =>
                  exportToCsv(
                    'businesses.csv',
                    ['Business Name', 'Category', 'Owner', 'Phone', 'Town', 'District', 'Plan', 'Status'],
                    businesses.map((b) => [
                      b.name,
                      b.primaryCategorySlug,
                      b.ownerId?.name || '',
                      b.phone,
                      b.town,
                      b.district,
                      b.subscription?.planId?.name || 'Trial',
                      b.status,
                    ])
                  )
                }
              >
                Export CSV
              </Button>
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpenCreate(true)}>
                Add Business
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <BulkActionBar
        selectedCount={selected.length}
        onClear={() => setSelected([])}
        enableLabel="Activate Selected"
        disableLabel="Suspend Selected"
        onEnable={() => handleBulkAction('activate')}
        onDisable={() => handleBulkAction('suspend')}
        onDelete={() => setBulkDeleteOpen(true)}
      />

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={businesses.length > 0 && selected.length === businesses.length}
                    indeterminate={selected.length > 0 && selected.length < businesses.length}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </TableCell>
                <TableCell>Business</TableCell>
                <TableCell>Owner</TableCell>
                <TableCell>Location</TableCell>
                <TableCell>Plan</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Approval & Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {businesses.map((b) => (
                <TableRow key={b._id} hover selected={selected.includes(b._id)}>
                  <TableCell padding="checkbox">
                    <Checkbox checked={selected.includes(b._id)} onChange={() => toggleOne(b._id)} />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>{b.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{b.primaryCategorySlug}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{b.ownerId?.name || '-'}</Typography>
                    <Typography variant="caption" color="text.secondary">{b.phone}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{b.town || '-'}</Typography>
                    <Typography variant="caption" color="text.secondary">{b.district}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={b.subscription?.planId?.name || 'Trial'} variant="outlined" />
                  </TableCell>
                  <TableCell>
                    <StatusPill status={b.status} />
                  </TableCell>
                  <TableCell align="right">
                    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                      <StatusActionButtons
                        status={b.status}
                        onApprove={() =>
                          setStatusConfirm({
                            id: b._id,
                            status: 'active',
                            title: `Approve "${b.name}"?`,
                            message: 'This business will be activated and can use the Owner Mobile App immediately.',
                            confirmText: 'Approve & Activate',
                            variant: 'success',
                          })
                        }
                        onSuspend={() =>
                          setStatusConfirm({
                            id: b._id,
                            status: 'suspended',
                            reason: 'Suspended by Super Admin',
                            title: `Suspend "${b.name}"?`,
                            message: 'The owner and staff will be blocked from accessing this business until reactivated.',
                            confirmText: 'Suspend Business',
                            variant: 'warning',
                          })
                        }
                        onActivate={() =>
                          setStatusConfirm({
                            id: b._id,
                            status: 'active',
                            title: `Reactivate "${b.name}"?`,
                            message: 'Restore active access for this business and its team?',
                            confirmText: 'Activate',
                            variant: 'success',
                          })
                        }
                      />
                      <SoftIconActions
                        onView={() => openDetails(b._id)}
                        onEdit={() => setEditTarget({ ...b })}
                        onDelete={() => setDeleteTarget(b)}
                      />
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {businesses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">No businesses found</Typography>
                  </TableCell>
                </TableRow>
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

      <Dialog
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        fullWidth
        maxWidth="md"
        fullScreen={isMobile}
      >
        <form noValidate onSubmit={handleEditSave}>
          <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem' }}>Edit Business Details</DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  label="Business Name *"
                  error={!!editErrors.name}
                  helperText={editErrors.name}
                  value={editTarget?.name || ''}
                  onChange={(e) => {
                    setEditErrors({ ...editErrors, name: '' });
                    setEditTarget({ ...editTarget, name: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  label="Phone *"
                  error={!!editErrors.phone}
                  helperText={editErrors.phone}
                  value={editTarget?.phone || ''}
                  onChange={(e) => {
                    setEditErrors({ ...editErrors, phone: '' });
                    setEditTarget({ ...editTarget, phone: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Town"
                  value={editTarget?.town || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, town: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="District"
                  value={editTarget?.district || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, district: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Email (Optional)"
                  value={editTarget?.email || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="GSTIN (Optional)"
                  value={editTarget?.gstin || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, gstin: e.target.value.toUpperCase() })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  label="Assigned Category"
                  value={editTarget?.primaryCategorySlug || 'construction-equipment'}
                  onChange={(e) => setEditTarget({ ...editTarget, primaryCategorySlug: e.target.value })}
                >
                  {categories.map((c) => (
                    <MenuItem key={c.slug} value={c.slug}>{c.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  type="password"
                  label="Reset Owner App Password (optional)"
                  placeholder="Min 6 chars to reset"
                  value={editTarget?.newPassword || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, newPassword: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={() => setEditTarget(null)} variant="outlined" size="large">Cancel</Button>
            <Button type="submit" variant="contained" size="large">Save Changes</Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete Business"
        message={`Delete "${deleteTarget?.name}" permanently?`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        title="Bulk Delete Businesses"
        message={`Permanently delete ${selected.length} selected business(es)?`}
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
          await updateStatus(statusConfirm.id, statusConfirm.status, statusConfirm.reason || '');
          setStatusConfirm(null);
        }}
      />

      {/* Add Business Modal (with Category, Phone & App Password) */}
      <Dialog
        open={openCreate}
        onClose={() => setOpenCreate(false)}
        fullWidth
        maxWidth="md"
        fullScreen={isMobile}
      >
        <form noValidate autoComplete="off" onSubmit={handleCreateBusiness}>
          <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem' }}>
            Add New Rental Business & App Credentials
          </DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Business / Yard Name *"
                  error={!!createErrors.businessName}
                  helperText={createErrors.businessName}
                  value={createForm.businessName}
                  onChange={(e) => {
                    setCreateErrors({ ...createErrors, businessName: '' });
                    setCreateForm({ ...createForm, businessName: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Owner Name *"
                  error={!!createErrors.ownerName}
                  helperText={createErrors.ownerName}
                  value={createForm.ownerName}
                  onChange={(e) => {
                    setCreateErrors({ ...createErrors, ownerName: '' });
                    setCreateForm({ ...createForm, ownerName: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Mobile Number (App Login ID) *"
                  autoComplete="off"
                  name="new_owner_phone"
                  error={!!createErrors.phone}
                  helperText={createErrors.phone}
                  value={createForm.phone}
                  onChange={(e) => {
                    setCreateErrors({ ...createErrors, phone: '' });
                    setCreateForm({ ...createForm, phone: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  type="password"
                  label="Owner App Password *"
                  autoComplete="new-password"
                  name="new_owner_password"
                  error={!!createErrors.password}
                  helperText={createErrors.password || 'Minimum 6 characters'}
                  value={createForm.password}
                  onChange={(e) => {
                    setCreateErrors({ ...createErrors, password: '' });
                    setCreateForm({ ...createForm, password: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  label="Assign Category *"
                  value={createForm.primaryCategorySlug}
                  onChange={(e) => setCreateForm({ ...createForm, primaryCategorySlug: e.target.value })}
                >
                  {categories.map((c) => (
                    <MenuItem key={c.slug} value={c.slug}>{c.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  fullWidth
                  label="Subscription Plan"
                  value={createForm.planId}
                  onChange={(e) => setCreateForm({ ...createForm, planId: e.target.value })}
                >
                  {plans.map((p) => (
                    <MenuItem key={p._id} value={p._id}>{p.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Town / Area"
                  value={createForm.town}
                  onChange={(e) => setCreateForm({ ...createForm, town: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="District"
                  value={createForm.district}
                  onChange={(e) => setCreateForm({ ...createForm, district: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={() => setOpenCreate(false)} variant="outlined" size="large">Cancel</Button>
            <Button type="submit" variant="contained" size="large">Create Business</Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={!!detailsData}
        onClose={() => setDetailsData(null)}
        fullWidth
        maxWidth="md"
      >
        {detailsData && (
          <>
            <DialogTitle sx={{ pb: 1 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Typography variant="h6" fontWeight={800}>
                  {detailsData.business?.name}
                </Typography>
                <StatusPill status={detailsData.business?.status} />
              </Stack>
              <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)} sx={{ mt: 1 }} variant="scrollable" scrollButtons="auto">
                <Tab label="Overview" />
                <Tab label={`Orders (${detailsData.recentBookings?.length || 0})`} />
                <Tab label={`Equipment (${detailsData.equipment?.length || 0})`} />
                <Tab label={`Staff (${detailsData.members?.length || 0})`} />
              </Tabs>
            </DialogTitle>
            <DialogContent dividers>
              <Stack spacing={2.5}>
                {detailTab === 0 && (
                  <>
                    <Box sx={{ p: 2, borderRadius: '10px', bgcolor: 'background.default', border: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="body2" color="text.secondary">
                        <strong>Owner:</strong> {detailsData.business?.ownerId?.name || '-'} ({detailsData.business?.phone})
                        <br />
                        <strong>Location:</strong> {detailsData.business?.town || '-'}, {detailsData.business?.district || '-'}
                        <br />
                        <strong>Subscription:</strong> {detailsData.subscription?.planId?.name || 'Trial'} ({detailsData.subscription?.status || '-'})
                        {detailsData.subscription?.expiresAt
                          ? ` • Expires: ${new Date(detailsData.subscription.expiresAt).toLocaleDateString('en-IN')}`
                          : ''}
                        {detailsData.subscription?.daysLeft !== null && detailsData.subscription?.daysLeft !== undefined
                          ? ` (${detailsData.subscription.daysLeft < 0 ? `Expired ${Math.abs(detailsData.subscription.daysLeft)}d ago` : detailsData.subscription.daysLeft === 0 ? 'Expires today' : `${detailsData.subscription.daysLeft}d left`})`
                          : ''}
                      </Typography>
                    </Box>

                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 6, sm: 2.4 }}>
                        <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Equip</Typography><Typography variant="h6" fontWeight={800}>{detailsData.counts?.equipmentCount ?? 0}</Typography></CardContent></Card>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2.4 }}>
                        <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Assets</Typography><Typography variant="h6" fontWeight={800}>{detailsData.counts?.assetCount ?? 0}</Typography></CardContent></Card>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2.4 }}>
                        <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Today Orders</Typography><Typography variant="h6" fontWeight={800}>{detailsData.counts?.todayCount ?? 0}</Typography></CardContent></Card>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2.4 }}>
                        <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Total Orders</Typography><Typography variant="h6" fontWeight={800}>{detailsData.counts?.bookingCount ?? 0}</Typography></CardContent></Card>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 2.4 }}>
                        <Card><CardContent sx={{ p: 1.5 }}><Typography variant="caption">Branches</Typography><Typography variant="h6" fontWeight={800}>{detailsData.counts?.branchCount ?? 0}</Typography></CardContent></Card>
                      </Grid>
                    </Grid>

                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                        <Typography variant="subtitle2" fontWeight={700}>
                          Branches / Yards ({(detailsData.branches || []).length})
                        </Typography>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<AddIcon />}
                          onClick={() => {
                            setBranchErr('');
                            setBranchForm({
                              _editId: null,
                              name: '',
                              phone: '',
                              town: detailsData.business?.town || '',
                              district: detailsData.business?.district || '',
                              address: '',
                              isMain: (detailsData.branches || []).length === 0,
                            });
                            setBranchModalOpen(true);
                          }}
                        >
                          Add Branch
                        </Button>
                      </Stack>
                      {(detailsData.branches || []).length === 0 ? (
                        <Typography variant="caption" color="text.secondary">
                          No branches added yet.
                        </Typography>
                      ) : (
                        <Stack spacing={1}>
                          {detailsData.branches.map((br) => (
                            <Box
                              key={br._id}
                              sx={{ p: 1.25, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}
                            >
                              <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                                <Box>
                                  <Typography variant="body2" fontWeight={700}>
                                    {br.name} {br.isMain ? <Chip size="small" label="MAIN" color="success" sx={{ ml: 0.5, height: 18, fontSize: 10 }} /> : null}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {[br.town, br.district, br.phone].filter(Boolean).join(' • ') || '-'}
                                  </Typography>
                                </Box>
                                <SoftIconActions
                                  onEdit={() => {
                                    setBranchErr('');
                                    setBranchForm({
                                      _editId: br._id,
                                      name: br.name || '',
                                      phone: br.phone || '',
                                      town: br.town || '',
                                      district: br.district || '',
                                      address: br.address || '',
                                      isMain: !!br.isMain,
                                    });
                                    setBranchModalOpen(true);
                                  }}
                                  onDelete={() => setBranchDeleteTarget(br)}
                                />
                              </Stack>
                            </Box>
                          ))}
                        </Stack>
                      )}
                    </Box>
                  </>
                )}

                {detailTab === 1 && (() => {
                  const now = new Date();
                  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                  const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
                  const startOf7d = new Date(startOfToday.getTime() - 7 * 86400000);
                  const startOf30d = new Date(startOfToday.getTime() - 30 * 86400000);

                  const allOrders = detailsData.recentBookings || [];
                  const filteredOrders = allOrders.filter((b) => {
                    const created = new Date(b.createdAt);
                    if (orderDateFilter === 'today' && created < startOfToday) return false;
                    if (orderDateFilter === 'yesterday' && (created < startOfYesterday || created >= startOfToday)) return false;
                    if (orderDateFilter === '7d' && created < startOf7d) return false;
                    if (orderDateFilter === '30d' && created < startOf30d) return false;
                    if (orderStatusFilter !== 'all' && b.status !== orderStatusFilter) return false;
                    if (orderSearch.trim()) {
                      const q = orderSearch.toLowerCase();
                      const itemsStr = (b.items || []).map((i) => i.equipmentName || '').join(' ').toLowerCase();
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
                    <Stack spacing={1.5}>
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
                          <MenuItem value="confirmed">Confirmed</MenuItem>
                          <MenuItem value="dispatched">Dispatched</MenuItem>
                          <MenuItem value="active">Active</MenuItem>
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
                        <Stack spacing={1}>
                          {pagedOrders.map((b) => (
                            <Box key={b._id} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '10px' }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                <Typography variant="body2" fontWeight={700}>
                                  {b.bookingNumber || 'Order'} • {b.customerId?.name || b.customerName || 'Customer'} ({b.customerId?.phone || b.customerPhone || '-'})
                                </Typography>
                                <Stack direction="row" spacing={0.75}>
                                  <Chip
                                    size="small"
                                    label={b.status}
                                    color={
                                      b.status === 'cancelled'
                                        ? 'error'
                                        : b.status === 'completed' || b.status === 'returned'
                                          ? 'success'
                                          : b.status === 'active' || b.status === 'dispatched'
                                            ? 'primary'
                                            : b.status === 'confirmed'
                                              ? 'info'
                                              : 'default'
                                    }
                                    variant="outlined"
                                  />
                                  <Chip size="small" label={`₹${Math.round((b.pricing?.totalAmountPaise || 0) / 100)}`} />
                                </Stack>
                              </Stack>
                              <Typography variant="caption" color="text.secondary">
                                {new Date(b.createdAt).toLocaleString('en-IN')} • Paid: ₹{Math.round((b.pricing?.paidAmountPaise || 0) / 100)}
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

                {detailTab === 2 && (() => {
                  const allEquip = detailsData.equipment || [];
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
                    <Stack spacing={1.5}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                        <Typography variant="subtitle2" fontWeight={700}>
                          Equipment, Category Fields & Custom Fields ({filteredEquip.length})
                        </Typography>
                        <Stack direction="row" spacing={1}>
                          <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={handleOpenAddEquip}>
                            Add Equipment
                          </Button>
                        </Stack>
                      </Stack>
                      {equipDeleteError && (
                        <Typography variant="caption" color="error" fontWeight={700}>
                          {equipDeleteError}
                        </Typography>
                      )}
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
                              {detailsData.categoryMap?.[slug]?.name || slug}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Stack>
                      {pagedEquip.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                          No equipment found.
                        </Typography>
                      ) : (
                        <Stack spacing={1.2}>
                          {pagedEquip.map((eq) => {
                            const catInfo = detailsData.categoryMap?.[eq.categorySlug];
                            const attrEntries = Object.entries(eq.attributes || {});
                            const customFields = eq.customFields || [];
                            return (
                              <Box key={eq._id} sx={{ p: 1.5, borderRadius: '10px', border: '1px solid', borderColor: 'divider' }}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                  <Typography variant="body2" fontWeight={800}>{eq.name}</Typography>
                                  <Stack direction="row" spacing={0.75} alignItems="center">
                                    <Chip size="small" label={catInfo?.name || eq.categorySlug} color="primary" variant="outlined" />
                                    {eq.branchId?.name && <Chip size="small" label={`Branch: ${eq.branchId.name}`} variant="outlined" />}
                                    <SoftIconActions
                                      onEdit={() => handleOpenEditEquip(eq)}
                                      onDelete={() => {
                                        setEquipDeleteError('');
                                        setEquipDeleteTarget(eq);
                                      }}
                                    />
                                  </Stack>
                                </Stack>
                                {attrEntries.length > 0 && (
                                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap mt={1}>
                                    {attrEntries.map(([k, v]) => {
                                      const meta = catInfo?.attributes?.[k];
                                      const valStr = Array.isArray(v)
                                        ? v.join(', ')
                                        : typeof v === 'boolean'
                                        ? v ? 'Yes' : 'No'
                                        : `${v}${meta?.unit ? ` ${meta.unit}` : ''}`;
                                      return <Chip key={k} size="small" label={`${meta?.label || k}: ${valStr}`} />;
                                    })}
                                  </Stack>
                                )}
                                {customFields.length > 0 && (
                                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap mt={1}>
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
                                )}
                              </Box>
                            );
                          })}
                        </Stack>
                      )}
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
                    </Stack>
                  );
                })()}

                {detailTab === 3 && (() => {
                  const allStaff = detailsData.members || [];
                  const filteredStaff = allStaff.filter((m) => {
                    if (!staffSearch.trim()) return true;
                    const q = staffSearch.toLowerCase();
                    const roles = (m.roleIds || []).map((r) => r.name).join(' ').toLowerCase();
                    return (
                      (m.userId?.name || '').toLowerCase().includes(q) ||
                      (m.userId?.phone || '').toLowerCase().includes(q) ||
                      roles.includes(q)
                    );
                  });
                  const pagedStaff = filteredStaff.slice(
                    staffPage * staffRowsPerPage,
                    staffPage * staffRowsPerPage + staffRowsPerPage
                  );

                  return (
                    <Stack spacing={1.5}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="subtitle2" fontWeight={700}>
                          Team Members ({filteredStaff.length})
                        </Typography>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<AddIcon />}
                          onClick={() => {
                            setEditingStaffId(null);
                            setBizStaffForm({
                              name: '',
                              phone: '',
                              email: '',
                              password: '',
                              roleKey: 'staff',
                              roleIds: [],
                              status: 'active',
                              canLogin: true,
                              excludeFromBookingStaff: false,
                            });
                            setBizStaffError('');
                            setOpenAddStaff(true);
                          }}
                        >
                          Add Staff
                        </Button>
                      </Stack>
                      <TextField
                        size="small"
                        placeholder="Search staff name, phone, role..."
                        value={staffSearch}
                        onChange={(e) => {
                          setStaffPage(0);
                          setStaffSearch(e.target.value);
                        }}
                      />
                      {pagedStaff.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                          No staff members found.
                        </Typography>
                      ) : (
                        <Stack spacing={1}>
                          {pagedStaff.map((m) => (
                            <Box key={m._id} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '10px' }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                                <Box>
                                  <Typography variant="body2" fontWeight={700}>
                                    {m.userId?.name}
                                    {m.canLogin === false ? <Chip size="small" label="No Login" sx={{ ml: 0.75, height: 18, fontSize: 10 }} /> : null}
                                    {m.excludeFromBookingStaff ? <Chip size="small" label="Hidden in Attendance" variant="outlined" sx={{ ml: 0.75, height: 18, fontSize: 10 }} /> : null}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {m.userId?.phone} • {m.isOwner ? 'Owner' : (m.roleIds || []).map((r) => r.name).filter(Boolean).join(', ') || 'Staff'}
                                  </Typography>
                                </Box>
                                {!m.isOwner && (
                                  <SoftIconActions
                                    onEdit={() => {
                                      setEditingStaffId(m._id);
                                      setBizStaffForm({
                                        name: m.userId?.name || '',
                                        phone: m.userId?.phone || '',
                                        email: m.userId?.email || '',
                                        password: '',
                                        roleKey: 'staff',
                                        roleIds: (m.roleIds || []).map((r) => r?._id || r).filter(Boolean),
                                        status: m.status || 'active',
                                        canLogin: m.canLogin !== false,
                                        excludeFromBookingStaff: !!m.excludeFromBookingStaff,
                                      });
                                      setBizStaffError('');
                                      setOpenAddStaff(true);
                                    }}
                                    onDelete={() => setStaffDeleteTarget(m)}
                                  />
                                )}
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
              </Stack>
            </DialogContent>
            <DialogActions sx={{ p: 2 }}>
              <Button onClick={() => setDetailsData(null)} variant="contained">
                Close
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog open={openAddEquip} onClose={() => { setEditingEquipId(null); setOpenAddEquip(false); }} fullWidth maxWidth="md">
        <form onSubmit={(e) => handleAddBusinessEquipment(e, false)}>
          <DialogTitle fontWeight={800}>
            {editingEquipId ? `Edit Equipment — ${detailsData?.business?.name}` : `Add Equipment to ${detailsData?.business?.name}`}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {equipError && (
                <Typography variant="caption" color="error" fontWeight={700}>
                  {equipError}
                </Typography>
              )}
              {equipSuccess && (
                <Typography variant="caption" color="success.main" fontWeight={700}>
                  {equipSuccess}
                </Typography>
              )}

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    required
                    fullWidth
                    label="Category"
                    value={equipForm.categorySlug}
                    onChange={(e) =>
                      setEquipForm({ ...equipForm, categorySlug: e.target.value, subcategorySlug: '', attributes: {} })
                    }
                  >
                    {categories.filter((c) => c.isActive !== false).map((c) => (
                      <MenuItem key={c.slug} value={c.slug}>{c.name}</MenuItem>
                    ))}
                  </TextField>
                </Grid>

                {(() => {
                  const selectedCat = categories.find((c) => c.slug === equipForm.categorySlug);
                  const activeSubs = (selectedCat?.subcategories || []).filter((s) => s.isActive !== false);
                  const selectedSub = activeSubs.find((s) => s.slug === equipForm.subcategorySlug);
                  const subAttrs = (selectedSub?.attributes || [])
                    .filter((a) => a.isActive !== false)
                    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
                  const activeAttrs =
                    subAttrs.length > 0
                      ? subAttrs
                      : (selectedCat?.attributes || [])
                          .filter((a) => a.isActive !== false)
                          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
                  return (
                    <>
                      {activeSubs.length > 0 && (
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            select
                            fullWidth
                            label="Subcategory (optional)"
                            value={equipForm.subcategorySlug}
                            onChange={(e) => setEquipForm({ ...equipForm, subcategorySlug: e.target.value })}
                          >
                            <MenuItem value="">None</MenuItem>
                            {activeSubs.map((s) => (
                              <MenuItem key={s.slug} value={s.slug}>{s.name}</MenuItem>
                            ))}
                          </TextField>
                        </Grid>
                      )}

                      {(detailsData?.branches || []).length > 0 && (
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            select
                            fullWidth
                            label="Branch / Yard"
                            value={equipForm.branchId}
                            onChange={(e) => setEquipForm({ ...equipForm, branchId: e.target.value })}
                          >
                            <MenuItem value="">Default</MenuItem>
                            {detailsData.branches.map((br) => (
                              <MenuItem key={br._id} value={br._id}>
                                {br.name}{br.town ? ` (${br.town})` : ''}
                              </MenuItem>
                            ))}
                          </TextField>
                        </Grid>
                      )}

                      {activeAttrs.map((attr) => {
                        const val = equipForm.attributes?.[attr.key];
                        if (attr.type === 'boolean') {
                          return (
                            <Grid key={attr.key} size={{ xs: 12, sm: 6 }}>
                              <TextField
                                select
                                fullWidth
                                required={!!attr.required}
                                label={attr.label}
                                value={val === true ? 'true' : val === false ? 'false' : ''}
                                onChange={(e) =>
                                  setEquipForm({
                                    ...equipForm,
                                    attributes: { ...equipForm.attributes, [attr.key]: e.target.value === 'true' },
                                  })
                                }
                              >
                                <MenuItem value="true">Yes</MenuItem>
                                <MenuItem value="false">No</MenuItem>
                              </TextField>
                            </Grid>
                          );
                        }
                        if (attr.type === 'dropdown' && attr.options?.length) {
                          return (
                            <Grid key={attr.key} size={{ xs: 12, sm: 6 }}>
                              <TextField
                                select
                                required={!!attr.required}
                                fullWidth
                                label={attr.label}
                                value={val || ''}
                                onChange={(e) =>
                                  setEquipForm({
                                    ...equipForm,
                                    attributes: { ...equipForm.attributes, [attr.key]: e.target.value },
                                  })
                                }
                              >
                                {attr.options.map((opt) => (
                                  <MenuItem key={opt} value={opt}>{opt}</MenuItem>
                                ))}
                              </TextField>
                            </Grid>
                          );
                        }
                        return (
                          <Grid key={attr.key} size={{ xs: 12, sm: 6 }}>
                            <TextField
                              required={!!attr.required}
                              fullWidth
                              type={attr.type === 'number' || attr.type === 'decimal' ? 'number' : attr.type === 'date' ? 'date' : 'text'}
                              label={`${attr.label}${attr.unit ? ` (${attr.unit})` : ''}`}
                              slotProps={attr.type === 'date' ? { inputLabel: { shrink: true } } : undefined}
                              value={val ?? ''}
                              onChange={(e) =>
                                setEquipForm({
                                  ...equipForm,
                                  attributes: { ...equipForm.attributes, [attr.key]: e.target.value },
                                })
                              }
                            />
                          </Grid>
                        );
                      })}
                    </>
                  );
                })()}
              </Grid>

              <Divider />
              <Typography variant="subtitle2" fontWeight={700}>Custom Fields (Optional)</Typography>
              {(equipForm.customFields || []).map((cf, i) => (
                <Stack key={i} direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                  <Typography variant="body2"><strong>{cf.label}:</strong> {cf.value}</Typography>
                  <Button
                    size="small"
                    color="error"
                    onClick={() =>
                      setEquipForm({ ...equipForm, customFields: equipForm.customFields.filter((_, idx) => idx !== i) })
                    }
                  >
                    Remove
                  </Button>
                </Stack>
              ))}
              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  fullWidth
                  label="Field Name"
                  value={newCustomField.label}
                  onChange={(e) => setNewCustomField({ ...newCustomField, label: e.target.value })}
                />
                <TextField
                  size="small"
                  fullWidth
                  label="Value"
                  value={newCustomField.value}
                  onChange={(e) => setNewCustomField({ ...newCustomField, value: e.target.value })}
                />
                <Button
                  variant="outlined"
                  sx={{ flexShrink: 0 }}
                  onClick={() => {
                    if (!newCustomField.label.trim() || !newCustomField.value.trim()) return;
                    setEquipForm({
                      ...equipForm,
                      customFields: [
                        ...equipForm.customFields,
                        { label: newCustomField.label.trim(), value: newCustomField.value.trim() },
                      ],
                    });
                    setNewCustomField({ label: '', value: '' });
                  }}
                >
                  Add
                </Button>
              </Stack>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setOpenAddEquip(false)} variant="outlined">Cancel</Button>
            <Button type="button" variant="outlined" onClick={() => handleAddBusinessEquipment(null, true)}>
              Save & Add Another
            </Button>
            <Button type="submit" variant="contained">Save Equipment</Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!equipDeleteTarget}
        title="Delete Equipment"
        message={`Delete "${equipDeleteTarget?.name}"? Allowed only if there are no active or confirmed orders.`}
        onClose={() => setEquipDeleteTarget(null)}
        onConfirm={handleDeleteBusinessEquipment}
      />

      <Dialog open={openAddStaff} onClose={() => setOpenAddStaff(false)} fullWidth maxWidth="xs">
        <form onSubmit={handleAddBusinessStaff}>
          <DialogTitle fontWeight={800}>Add Staff to {detailsData?.business?.name}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {bizStaffError && (
                <Typography variant="caption" color="error" fontWeight={700}>
                  {bizStaffError}
                </Typography>
              )}
              <TextField
                required
                label="Staff Name *"
                value={bizStaffForm.name}
                onChange={(e) => setBizStaffForm({ ...bizStaffForm, name: e.target.value })}
              />
              <TextField
                required
                label="Phone Number *"
                value={bizStaffForm.phone}
                onChange={(e) => setBizStaffForm({ ...bizStaffForm, phone: e.target.value })}
              />
              <TextField
                label="Email (optional)"
                value={bizStaffForm.email}
                onChange={(e) => setBizStaffForm({ ...bizStaffForm, email: e.target.value })}
              />
              <TextField
                required={!editingStaffId}
                type="password"
                label={editingStaffId ? 'New Password (leave blank to keep)' : 'Login Password (min 6 chars) *'}
                value={bizStaffForm.password}
                onChange={(e) => setBizStaffForm({ ...bizStaffForm, password: e.target.value })}
              />
              {editingStaffId ? (
                <>
                  <TextField
                    select
                    label="Status"
                    value={bizStaffForm.status || 'active'}
                    onChange={(e) => setBizStaffForm({ ...bizStaffForm, status: e.target.value })}
                  >
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="inactive">Inactive</MenuItem>
                  </TextField>
                  {(detailsData?.roles || []).length > 0 && (
                    <Box>
                      <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                        Assigned Roles
                      </Typography>
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        {detailsData.roles.map((r) => {
                          const selected = (bizStaffForm.roleIds || []).includes(r._id);
                          return (
                            <Chip
                              key={r._id}
                              label={r.name}
                              clickable
                              color={selected ? 'primary' : 'default'}
                              variant={selected ? 'filled' : 'outlined'}
                              onClick={() =>
                                setBizStaffForm((prev) => ({
                                  ...prev,
                                  roleIds: selected
                                    ? (prev.roleIds || []).filter((id) => id !== r._id)
                                    : [...(prev.roleIds || []), r._id],
                                }))
                              }
                            />
                          );
                        })}
                      </Stack>
                    </Box>
                  )}
                </>
              ) : (
                <TextField
                  select
                  label="Role"
                  value={bizStaffForm.roleKey}
                  onChange={(e) => setBizStaffForm({ ...bizStaffForm, roleKey: e.target.value })}
                >
                  <MenuItem value="manager">Manager</MenuItem>
                  <MenuItem value="operator">Operator</MenuItem>
                  <MenuItem value="staff">Staff</MenuItem>
                </TextField>
              )}
              <FormControlLabel
                control={
                  <Switch
                    checked={bizStaffForm.canLogin !== false}
                    onChange={(e) => setBizStaffForm({ ...bizStaffForm, canLogin: e.target.checked })}
                  />
                }
                label="Allow App Login"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!bizStaffForm.excludeFromBookingStaff}
                    onChange={(e) => setBizStaffForm({ ...bizStaffForm, excludeFromBookingStaff: e.target.checked })}
                  />
                }
                label="Hide from Booking Staff / Attendance"
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => { setEditingStaffId(null); setOpenAddStaff(false); }} variant="outlined">Cancel</Button>
            <Button type="submit" variant="contained">{editingStaffId ? 'Update Staff' : 'Add Staff'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={branchModalOpen} onClose={() => setBranchModalOpen(false)} fullWidth maxWidth="xs">
        <form onSubmit={handleSaveBranch}>
          <DialogTitle fontWeight={800}>{branchForm._editId ? 'Edit Branch' : 'Add Branch / Yard'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={1.5}>
              {branchErr && (
                <Typography variant="caption" color="error" fontWeight={700}>
                  {branchErr}
                </Typography>
              )}
              <TextField
                required
                label="Branch Name *"
                value={branchForm.name}
                onChange={(e) => setBranchForm((p) => ({ ...p, name: e.target.value }))}
              />
              <TextField
                label="Phone (Optional)"
                value={branchForm.phone}
                onChange={(e) => setBranchForm((p) => ({ ...p, phone: e.target.value }))}
              />
              <TextField
                label="Town"
                value={branchForm.town}
                onChange={(e) => setBranchForm((p) => ({ ...p, town: e.target.value }))}
              />
              <TextField
                label="District"
                value={branchForm.district}
                onChange={(e) => setBranchForm((p) => ({ ...p, district: e.target.value }))}
              />
              <TextField
                label="Address (Optional)"
                value={branchForm.address}
                onChange={(e) => setBranchForm((p) => ({ ...p, address: e.target.value }))}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!branchForm.isMain}
                    onChange={(e) => setBranchForm((p) => ({ ...p, isMain: e.target.checked }))}
                  />
                }
                label="Main Branch"
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setBranchModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">{branchForm._editId ? 'Update Branch' : 'Save Branch'}</Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!branchDeleteTarget}
        title="Delete Branch?"
        message={`Delete branch "${branchDeleteTarget?.name}"?`}
        confirmText="Delete"
        variant="danger"
        onClose={() => setBranchDeleteTarget(null)}
        onConfirm={async () => {
          await adminApi.delete(`/admin/businesses/${detailsData.business._id}/branches/${branchDeleteTarget._id}`);
          setBranchDeleteTarget(null);
          await refreshDetails(detailsData.business._id);
        }}
      />

      <ConfirmDeleteDialog
        open={!!staffDeleteTarget}
        title="Remove Staff Member?"
        message={`Remove "${staffDeleteTarget?.userId?.name}" from this business?`}
        confirmText="Remove"
        variant="danger"
        onClose={() => setStaffDeleteTarget(null)}
        onConfirm={async () => {
          await adminApi.delete(`/admin/businesses/${detailsData.business._id}/staff/${staffDeleteTarget._id}`);
          setStaffDeleteTarget(null);
          await refreshDetails(detailsData.business._id);
        }}
      />
    </Stack>
  );
}
