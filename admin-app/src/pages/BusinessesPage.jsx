import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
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
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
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
  Download as DownloadIcon,
  UploadFile as UploadFileIcon,
  VisibilityOutlined as ViewIcon,
} from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { BulkActionBar } from '../components/BulkActionBar.jsx';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { SoftIconActions, StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

const formatPaiseInput = (paise) => {
  const n = Number(paise || 0);
  return n > 0 ? (n / 100).toFixed(2).replace(/\.00$/, '') : '';
};

const EMPTY_BRANCH_FORM = {
  _editId: null,
  name: '',
  phone: '',
  town: '',
  district: '',
  address: '',
  isMain: false,
};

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
  const [editSaving, setEditSaving] = useState(false);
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
  const [createSaving, setCreateSaving] = useState(false);
  const [createForm, setCreateForm] = useState({
    businessName: '',
    ownerName: '',
    phone: '',
    email: '',
    password: '',
    primaryCategorySlug: 'construction-equipment',
    planId: '',
    town: '',
    district: 'Kanyakumari',
  });
  const [openAddEquip, setOpenAddEquip] = useState(false);
  const [equipSaving, setEquipSaving] = useState(false);
  const equipFormRef = useRef(null);
  const [equipForm, setEquipForm] = useState({
    categorySlug: '',
    subcategorySlug: '',
    branchId: '',
    defaultUnit: 'day',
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
  const [bizStaffSaving, setBizStaffSaving] = useState(false);
  const [staffDeleteTarget, setStaffDeleteTarget] = useState(null);
  const [editingEquipId, setEditingEquipId] = useState(null);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchErr, setBranchErr] = useState('');
  const [branchSaving, setBranchSaving] = useState(false);
  const [branchDeleteTarget, setBranchDeleteTarget] = useState(null);
  const [branchForm, setBranchForm] = useState({ ...EMPTY_BRANCH_FORM });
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
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);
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

  const resetCreateForm = () => {
    setCreateErrors({});
    setCreateForm({
      businessName: '',
      ownerName: '',
      phone: '',
      email: '',
      password: '',
      primaryCategorySlug:
        categories.find((c) => c.isActive !== false)?.slug ||
        categories[0]?.slug ||
        'construction-equipment',
      planId: plans[0]?._id || '',
      town: '',
      district: 'Kanyakumari',
    });
  };

  const closeCreateModal = () => {
    if (createSaving) return;
    setOpenCreate(false);
    resetCreateForm();
  };

  const closeEditModal = () => {
    if (editSaving) return;
    setEditTarget(null);
    setEditErrors({});
  };

  const closeEquipModal = () => {
    if (equipSaving) return;
    setOpenAddEquip(false);
    setEditingEquipId(null);
    setEquipError('');
    setEquipSuccess('');
    setNewCustomField({ label: '', value: '' });
  };

  const closeStaffModal = () => {
    if (bizStaffSaving) return;
    setOpenAddStaff(false);
    setEditingStaffId(null);
    setBizStaffError('');
  };

  const closeBranchModal = () => {
    if (branchSaving) return;
    setBranchModalOpen(false);
    setBranchErr('');
    setBranchForm({ ...EMPTY_BRANCH_FORM });
  };

  const resetDetailsFilters = () => {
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
    setEquipDeleteError('');
  };

  const refreshDetails = async (bizId, resetTab = false) => {
    if (resetTab) {
      resetDetailsFilters();
    }
    const res = await adminApi.get(`/admin/businesses/${bizId}/details`);
    setDetailsData(res.data);
  };

  const handleOpenAddEquip = () => {
    const defaultCat =
      detailsData?.business?.primaryCategorySlug ||
      categories.find((c) => c.isActive !== false)?.slug ||
      categories[0]?.slug ||
      '';
    setEditingEquipId(null);
    setEquipForm({
      categorySlug: defaultCat,
      subcategorySlug: '',
      branchId: detailsData?.branches?.[0]?._id || '',
      defaultUnit: 'day',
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
    const applyRateAttr = (key, paise) => {
      if (paise > 0) attrs[key] = formatPaiseInput(paise);
      else delete attrs[key];
    };
    applyRateAttr('dailyRate', eq.rates?.dailyPaise);
    applyRateAttr('hourlyRate', eq.rates?.hourlyPaise);
    applyRateAttr('weeklyRate', eq.rates?.weeklyPaise);
    applyRateAttr('monthlyRate', eq.rates?.monthlyPaise);
    applyRateAttr('perAcreRate', eq.rates?.acrePaise);
    applyRateAttr('quantityRate', eq.rates?.quantityPaise);
    if (eq.rates?.customPaise > 0) {
      attrs.customRate = formatPaiseInput(eq.rates.customPaise);
    } else {
      delete attrs.customRate;
      delete attrs.custom_rate;
      delete attrs.custom_rental_rate;
    }
    const catObj = categories.find((c) => c.slug === eq.categorySlug);
    const subObj = (catObj?.subcategories || []).find((s) => s.slug === eq.subcategorySlug);
    const attrDefs = [...(catObj?.attributes || []), ...(subObj?.attributes || [])];
    attrDefs.forEach((def) => {
      if (def.type === 'multi_select' && typeof attrs[def.key] === 'string') {
        attrs[def.key] = attrs[def.key]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    });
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
    if (equipSaving) return;
    setEquipError('');
    setEquipSuccess('');
    if (!equipForm.categorySlug) {
      setEquipError('Please select a category.');
      return;
    }
    const pendingLabel = newCustomField.label.trim();
    const pendingValue = newCustomField.value.trim();
    if ((pendingLabel && !pendingValue) || (!pendingLabel && pendingValue)) {
      setEquipError('Please fill both Field Name and Value for the pending Custom Field (or clear it) before saving.');
      return;
    }
    const payload =
      pendingLabel && pendingValue
        ? {
            ...equipForm,
            customFields: [
              ...(equipForm.customFields || []),
              { label: pendingLabel, value: pendingValue },
            ],
          }
        : equipForm;
    setEquipSaving(true);
    try {
      if (editingEquipId) {
        await adminApi.patch(
          `/admin/businesses/${detailsData.business._id}/equipment/${editingEquipId}`,
          payload
        );
        await refreshDetails(detailsData.business._id);
        load();
        setEditingEquipId(null);
        setEquipError('');
        setEquipSuccess('');
        setNewCustomField({ label: '', value: '' });
        setOpenAddEquip(false);
        return;
      }
      await adminApi.post(`/admin/businesses/${detailsData.business._id}/equipment`, payload);
      await refreshDetails(detailsData.business._id);
      load();
      if (keepOpen) {
        setEquipForm((prev) => ({
          ...prev,
          subcategorySlug: '',
          defaultUnit: 'day',
          attributes: {},
          customFields: [],
        }));
        setNewCustomField({ label: '', value: '' });
        setEquipSuccess('Equipment saved! Ready to add another in this category.');
      } else {
        setEquipError('');
        setEquipSuccess('');
        setNewCustomField({ label: '', value: '' });
        setOpenAddEquip(false);
      }
    } catch (err) {
      setEquipError(err.response?.data?.error || 'Failed to save equipment');
    } finally {
      setEquipSaving(false);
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
    const safeCategories = Array.isArray(categories) ? categories : [];
    const primarySlug = detailsData?.business?.primaryCategorySlug;
    const defaultCat =
      safeCategories.find((c) => c.slug === primarySlug)?.slug ||
      safeCategories.find((c) => c.isActive !== false)?.slug ||
      safeCategories[0]?.slug ||
      '';
    setBulkCatSlug(defaultCat);
    setBulkCsvText('');
    setBulkFileName('');
    setBulkResult(null);
    setBulkError('');
    setOpenBulkImport(true);
  };

  const closeBulkImportModal = () => {
    if (bulkImporting) return;
    setOpenBulkImport(false);
    setBulkCsvText('');
    setBulkFileName('');
    setBulkResult(null);
    setBulkError('');
  };

  const handleDownloadTemplate = async () => {
    if (!bulkCatSlug) return;
    setBulkError('');
    try {
      const res = await adminApi.get(`/admin/categories/${bulkCatSlug}/template`);
      const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.data.filename || `${bulkCatSlug}-template.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBulkError(err.response?.data?.error || 'Could not download CSV template');
    }
  };

  const handleBulkCsvFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBulkError('');
    setBulkResult(null);
    try {
      const text = await file.text();
      setBulkFileName(file.name);
      setBulkCsvText(text);
    } catch {
      setBulkError('Could not read the selected CSV file');
    }
  };

  const handleBulkImportSubmit = async (e) => {
    e.preventDefault();
    if (bulkImporting || !detailsData?.business?._id) return;
    setBulkError('');
    setBulkResult(null);
    if (!bulkCatSlug || !bulkCsvText.trim()) {
      setBulkError('Please select a category and upload or paste CSV data');
      return;
    }
    setBulkImporting(true);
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
    } finally {
      setBulkImporting(false);
    }
  };

  const isValidIndianPhone = (val) => {
    let digits = String(val || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    return /^[6-9]\d{9}$/.test(digits);
  };

  const handleSaveBranch = async (e) => {
    e.preventDefault();
    if (branchSaving) return;
    setBranchErr('');
    if (!branchForm.name.trim() || branchForm.name.trim().length < 2) {
      setBranchErr('Branch name is required (min 2 chars)');
      return;
    }
    if (branchForm.phone.trim() && !isValidIndianPhone(branchForm.phone)) {
      setBranchErr('Enter a valid 10-digit Indian mobile number (starts with 6-9)');
      return;
    }
    setBranchSaving(true);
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
      setBranchErr('');
      setBranchForm({ ...EMPTY_BRANCH_FORM });
      await refreshDetails(detailsData.business._id);
    } catch (err) {
      setBranchErr(err.response?.data?.error || 'Could not save branch');
    } finally {
      setBranchSaving(false);
    }
  };

  const handleAddBusinessStaff = async (e) => {
    e.preventDefault();
    if (bizStaffSaving) return;
    setBizStaffError('');
    const trimmedName = bizStaffForm.name.trim();
    const trimmedPhone = bizStaffForm.phone.trim();
    const trimmedEmail = bizStaffForm.email.trim();
    const trimmedPassword = bizStaffForm.password.trim();
    if (trimmedName.length < 2) {
      setBizStaffError('Staff name must be at least 2 characters');
      return;
    }
    if (!isValidIndianPhone(trimmedPhone)) {
      setBizStaffError('Enter a valid 10-digit Indian phone (starts with 6-9)');
      return;
    }
    if (!editingStaffId && trimmedPassword.length < 6) {
      setBizStaffError('Password (min 6 chars) is required for new staff');
      return;
    }
    if (editingStaffId && bizStaffForm.password.length > 0 && trimmedPassword.length < 6) {
      setBizStaffError('New password must be at least 6 characters');
      return;
    }
    setBizStaffSaving(true);
    try {
      if (editingStaffId) {
        await adminApi.patch(`/admin/businesses/${detailsData.business._id}/staff/${editingStaffId}`, {
          name: trimmedName,
          phone: trimmedPhone,
          email: trimmedEmail,
          ...(trimmedPassword ? { password: trimmedPassword } : {}),
          canLogin: bizStaffForm.canLogin !== false,
          excludeFromBookingStaff: !!bizStaffForm.excludeFromBookingStaff,
          status: bizStaffForm.status || 'active',
          roleIds: bizStaffForm.roleIds || [],
        });
      } else {
        await adminApi.post(`/admin/businesses/${detailsData.business._id}/staff`, {
          ...bizStaffForm,
          name: trimmedName,
          phone: trimmedPhone,
          email: trimmedEmail,
          password: trimmedPassword,
        });
      }
      setOpenAddStaff(false);
      setEditingStaffId(null);
      setBizStaffError('');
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
    } finally {
      setBizStaffSaving(false);
    }
  };

  const handleCreateBusiness = async (e) => {
    e.preventDefault();
    if (createSaving) return;
    const businessName = createForm.businessName.trim();
    const ownerName = createForm.ownerName.trim();
    const phone = createForm.phone.trim();
    const email = createForm.email.trim();
    const password = createForm.password.trim();
    const town = createForm.town.trim();
    const district = createForm.district.trim();
    const errs = {};
    if (!businessName) errs.businessName = 'Business name is compulsory';
    if (!ownerName) errs.ownerName = 'Owner name is compulsory';
    if (!isValidIndianPhone(phone)) errs.phone = 'Enter valid 10-digit Indian mobile (starts with 6-9)';
    if (password.length < 6) errs.password = 'App password (min 6 chars) is compulsory';
    setCreateErrors(errs);
    if (Object.keys(errs).length) return;

    setCreateSaving(true);
    try {
      await adminApi.post('/admin/businesses', {
        ...createForm,
        businessName,
        ownerName,
        phone,
        email,
        password,
        town,
        district,
      });
      setOpenCreate(false);
      resetCreateForm();
      load();
    } catch (err) {
      setCreateErrors((prev) => ({
        ...prev,
        submit: err.response?.data?.error || 'Could not create business',
      }));
    } finally {
      setCreateSaving(false);
    }
  };

  const openDetails = async (id) => {
    resetDetailsFilters();
    const res = await adminApi.get(`/admin/businesses/${id}/details`);
    setDetailsData(res.data);
  };

  const load = (silent = false) => {
    adminApi
      .get('/admin/businesses', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          status: statusFilter,
          category: categoryFilter,
          search,
        },
        ...(silent ? { silent: true } : {}),
      })
      .then((res) => {
        setBusinesses(res.data.businesses || []);
        setSummary(res.data.summary || { activeCount: 0, pendingCount: 0, suspendedCount: 0 });
        setTotal(res.data.pagination?.total || 0);
      });
  };

  useEffect(() => {
    setSelected([]);
  }, [page, rowsPerPage, statusFilter, categoryFilter, search]);

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 15000);
    const onFocus = () => load(true);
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
    if (editSaving || !editTarget) return;
    const name = (editTarget.name || '').trim();
    const phone = (editTarget.phone || '').trim();
    const email = (editTarget.email || '').trim();
    const gstin = (editTarget.gstin || '').trim().toUpperCase();
    const address = (editTarget.address || '').trim();
    const town = (editTarget.town || '').trim();
    const district = (editTarget.district || '').trim();
    const rawNewPwd = editTarget.newPassword || '';
    const trimmedNewPwd = rawNewPwd.trim();
    const errs = {};
    if (!name) errs.name = 'Business name is compulsory';
    if (!isValidIndianPhone(phone)) errs.phone = 'Enter valid 10-digit Indian mobile (starts with 6-9)';
    if (rawNewPwd.length > 0 && trimmedNewPwd.length < 6) {
      errs.newPassword = 'New password must be at least 6 characters';
    }
    setEditErrors(errs);
    if (Object.keys(errs).length) return;
    setEditSaving(true);
    try {
      await adminApi.patch(`/admin/businesses/${editTarget._id}`, {
        name,
        phone,
        email,
        gstin,
        address,
        town,
        district,
        primaryCategorySlug: editTarget.primaryCategorySlug || '',
      });
      if (trimmedNewPwd.length >= 6) {
        await adminApi.post(`/admin/businesses/${editTarget._id}/reset-password`, {
          password: trimmedNewPwd,
        });
      }
      setEditTarget(null);
      setEditErrors({});
      load();
    } catch (err) {
      setEditErrors((prev) => ({
        ...prev,
        submit: err.response?.data?.error || 'Could not update business',
      }));
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (typedName) => {
    if (!deleteTarget) return;
    const confirmName = String(typedName || '').trim();
    if (confirmName !== String(deleteTarget.name || '').trim()) return;
    await adminApi.delete(
      `/admin/businesses/${deleteTarget._id}?confirmName=${encodeURIComponent(confirmName)}`,
      { data: { confirmName } }
    );
    setDeleteTarget(null);
    load();
  };

  const handleBulkAction = async (action, confirmText = '') => {
    await adminApi.post('/admin/businesses/bulk-action', {
      ids: selected,
      action,
      ...(action === 'delete' ? { confirmText: String(confirmText || '').trim() } : {}),
    });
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
                {categories.map((c) => (
                  <MenuItem key={c.slug} value={c.slug}>
                    {c.name}{c.isActive === false ? ' (Disabled)' : ''}
                  </MenuItem>
                ))}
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
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => {
                  resetCreateForm();
                  setOpenCreate(true);
                }}
              >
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
                        onEdit={() => {
                          setEditErrors({});
                          setEditTarget({ ...b, newPassword: '' });
                        }}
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
        onClose={closeEditModal}
        fullWidth
        maxWidth="md"
        fullScreen={isMobile}
      >
        <form noValidate onSubmit={handleEditSave}>
          <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem' }}>Edit Business Details</DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={2}>
              {editErrors.submit && (
                <Grid size={{ xs: 12 }}>
                  <Alert severity="error">{editErrors.submit}</Alert>
                </Grid>
              )}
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
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  label="Address (Optional)"
                  value={editTarget?.address || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, address: e.target.value })}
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
                  value={editTarget?.primaryCategorySlug || ''}
                  onChange={(e) => setEditTarget({ ...editTarget, primaryCategorySlug: e.target.value })}
                >
                  <MenuItem value="">Not assigned</MenuItem>
                  {categories
                    .filter((c) => c.isActive !== false || c.slug === editTarget?.primaryCategorySlug)
                    .map((c) => (
                      <MenuItem key={c.slug} value={c.slug}>
                        {c.name}{c.isActive === false ? ' (Disabled)' : ''}
                      </MenuItem>
                    ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  type="password"
                  label="Reset Owner App Password (optional)"
                  placeholder="Min 6 chars to reset"
                  error={!!editErrors.newPassword}
                  helperText={editErrors.newPassword || 'Leave blank to keep current password (min 6 chars to reset)'}
                  value={editTarget?.newPassword || ''}
                  onChange={(e) => {
                    setEditErrors({ ...editErrors, newPassword: '' });
                    setEditTarget({ ...editTarget, newPassword: e.target.value });
                  }}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={closeEditModal} variant="outlined" size="large" disabled={editSaving}>Cancel</Button>
            <Button type="submit" variant="contained" size="large" disabled={editSaving}>
              {editSaving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Permanently Delete Business"
        message={`This will permanently delete "${deleteTarget?.name}" and ALL of its data: Equipment, Units, Customers, Bookings, Invoices, Payments, Expenses, Maintenance, Staff, Roles, Branches, Attendance, Salaries, Support Tickets, Notifications, Subscription & exclusive owner/staff login accounts. This cannot be undone.`}
        confirmText="Permanently Delete"
        requireInputValue={deleteTarget?.name || ''}
        requireInputLabel="Type exact business name to confirm"
        requireInputPlaceholder={deleteTarget?.name || ''}
        requireInputHelper={`Enter "${deleteTarget?.name || ''}" exactly to enable deletion`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        title="Permanently Delete Businesses"
        message={`This will permanently delete ${selected.length} selected business(es) and ALL of their child data (Equipment, Customers, Bookings, Invoices, Payments, Staff, Branches, Subscriptions, etc.). This cannot be undone.`}
        confirmText="Permanently Delete All"
        requireInputValue="DELETE"
        requireInputLabel='Type "DELETE" to confirm'
        requireInputPlaceholder="DELETE"
        requireInputHelper="All selected businesses and their data will be permanently wiped"
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={(typed) => handleBulkAction('delete', typed)}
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
        onClose={closeCreateModal}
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
              {createErrors.submit && (
                <Grid size={{ xs: 12 }}>
                  <Alert severity="error">{createErrors.submit}</Alert>
                </Grid>
              )}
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
                  type="email"
                  label="Email (Optional)"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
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
                  {categories
                    .filter((c) => c.isActive !== false)
                    .map((c) => (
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
            <Button onClick={closeCreateModal} variant="outlined" size="large" disabled={createSaving}>Cancel</Button>
            <Button type="submit" variant="contained" size="large" disabled={createSaving}>
              {createSaving ? 'Creating...' : 'Create Business'}
            </Button>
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
                        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<UploadFileIcon />}
                            onClick={handleOpenBulkImport}
                          >
                            Bulk CSV Import
                          </Button>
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

      <Dialog open={openAddEquip} onClose={closeEquipModal} fullWidth maxWidth="md">
        <form ref={equipFormRef} onSubmit={(e) => handleAddBusinessEquipment(e, false)}>
          <DialogTitle fontWeight={800}>
            {editingEquipId ? `Edit Equipment — ${detailsData?.business?.name}` : `Add Equipment to ${detailsData?.business?.name}`}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {equipError && <Alert severity="error">{equipError}</Alert>}
              {equipSuccess && <Alert severity="success">{equipSuccess}</Alert>}

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    required
                    fullWidth
                    label="Category"
                    disabled={!!editingEquipId}
                    helperText={editingEquipId ? 'Category cannot be changed after creation' : undefined}
                    value={equipForm.categorySlug}
                    onChange={(e) =>
                      setEquipForm({ ...equipForm, categorySlug: e.target.value, subcategorySlug: '', attributes: {} })
                    }
                  >
                    {categories
                      .filter((c) => c.isActive !== false || c.slug === equipForm.categorySlug)
                      .map((c) => (
                        <MenuItem key={c.slug} value={c.slug}>
                          {c.name}{c.isActive === false ? ' (Disabled)' : ''}
                        </MenuItem>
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
                                onChange={(e) => {
                                  const nextAttrs = { ...equipForm.attributes };
                                  if (e.target.value === '') {
                                    delete nextAttrs[attr.key];
                                  } else {
                                    nextAttrs[attr.key] = e.target.value === 'true';
                                  }
                                  setEquipForm({
                                    ...equipForm,
                                    attributes: nextAttrs,
                                  });
                                }}
                              >
                                <MenuItem value="">Not set</MenuItem>
                                <MenuItem value="true">Yes</MenuItem>
                                <MenuItem value="false">No</MenuItem>
                              </TextField>
                            </Grid>
                          );
                        }
                        if (attr.type === 'multi_select') {
                          const selectedArr = Array.isArray(val)
                            ? val
                            : typeof val === 'string' && val.trim()
                              ? val.split(',').map((s) => s.trim()).filter(Boolean)
                              : [];
                          const hasPresetOptions = Array.isArray(attr.options) && attr.options.length > 0;
                          return (
                            <Grid key={attr.key} size={{ xs: 12, sm: 6 }}>
                              <Autocomplete
                                multiple
                                freeSolo={!hasPresetOptions}
                                options={attr.options || []}
                                value={selectedArr}
                                onChange={(_, newValue) =>
                                  setEquipForm({
                                    ...equipForm,
                                    attributes: {
                                      ...equipForm.attributes,
                                      [attr.key]: newValue
                                        .map((item) => String(item).trim())
                                        .filter(Boolean),
                                    },
                                  })
                                }
                                renderInput={(params) => (
                                  <TextField
                                    {...params}
                                    required={!!attr.required && selectedArr.length === 0}
                                    label={`${attr.label}${attr.unit ? ` (${attr.unit})` : ''}`}
                                    placeholder={hasPresetOptions ? 'Select options' : 'Type and press Enter'}
                                  />
                                )}
                              />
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
                                {!attr.required && <MenuItem value="">None</MenuItem>}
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
                    setEquipError('');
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
              <Typography variant="caption" color="text.secondary">
                Click Add to append multiple fields. If both Field Name and Value are filled when you save, it will be included automatically.
              </Typography>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeEquipModal} variant="outlined" disabled={equipSaving}>Cancel</Button>
            {!editingEquipId && (
              <Button
                type="button"
                variant="outlined"
                disabled={equipSaving}
                onClick={() => {
                  if (equipFormRef.current && !equipFormRef.current.reportValidity()) return;
                  handleAddBusinessEquipment(null, true);
                }}
              >
                {equipSaving ? 'Saving...' : 'Save & Add Another'}
              </Button>
            )}
            <Button type="submit" variant="contained" disabled={equipSaving}>
              {equipSaving ? 'Saving...' : 'Save Equipment'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={openBulkImport} onClose={closeBulkImportModal} fullWidth maxWidth="sm">
        <form onSubmit={handleBulkImportSubmit}>
          <DialogTitle fontWeight={800}>
            Bulk CSV Import — {detailsData?.business?.name}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {bulkError && <Alert severity="error">{bulkError}</Alert>}
              {bulkResult && (
                <Alert
                  severity={
                    bulkResult.failedCount > 0 && bulkResult.importedCount === 0
                      ? 'error'
                      : bulkResult.failedCount > 0
                        ? 'warning'
                        : 'success'
                  }
                >
                  <Typography variant="body2" fontWeight={700}>
                    Created: {bulkResult.importedCount ?? 0} | Failed: {bulkResult.failedCount ?? 0}
                  </Typography>
                  {Array.isArray(bulkResult.errors) && bulkResult.errors.length > 0 && (
                    <Box
                      component="ul"
                      sx={{ m: 0, mt: 0.75, pl: 2.25, maxHeight: 160, overflowY: 'auto' }}
                    >
                      {bulkResult.errors.map((errItem, idx) => (
                        <Typography key={`${errItem.row}-${idx}`} component="li" variant="caption">
                          Row {errItem.row}: {errItem.message}
                        </Typography>
                      ))}
                    </Box>
                  )}
                </Alert>
              )}

              <FormControl fullWidth required disabled={bulkImporting}>
                <InputLabel id="bulk-import-category-label">Category</InputLabel>
                <Select
                  labelId="bulk-import-category-label"
                  label="Category"
                  value={bulkCatSlug}
                  onChange={(e) => {
                    setBulkCatSlug(e.target.value);
                    setBulkError('');
                    setBulkResult(null);
                  }}
                >
                  {categories.length === 0 ? (
                    <MenuItem value="" disabled>
                      No categories available
                    </MenuItem>
                  ) : (
                    categories
                      .filter((c) => c.isActive !== false || c.slug === bulkCatSlug)
                      .map((c) => (
                        <MenuItem key={c.slug} value={c.slug}>
                          {c.name}{c.isActive === false ? ' (Disabled)' : ''}
                        </MenuItem>
                      ))
                  )}
                </Select>
              </FormControl>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} flexWrap="wrap" useFlexGap>
                <Button
                  type="button"
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  disabled={!bulkCatSlug || bulkImporting}
                  onClick={handleDownloadTemplate}
                >
                  Download CSV Template
                </Button>
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<UploadFileIcon />}
                  disabled={bulkImporting}
                >
                  Upload CSV File
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    hidden
                    onChange={handleBulkCsvFileChange}
                  />
                </Button>
                {bulkFileName && (
                  <Typography variant="caption" color="text.secondary">
                    {bulkFileName}
                  </Typography>
                )}
              </Stack>

              <TextField
                fullWidth
                multiline
                minRows={6}
                maxRows={12}
                label="CSV Data"
                placeholder="Paste CSV header and rows here, or upload a .csv file above..."
                disabled={bulkImporting}
                value={bulkCsvText}
                onChange={(e) => {
                  setBulkCsvText(e.target.value);
                  setBulkError('');
                }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeBulkImportModal} variant="outlined" disabled={bulkImporting}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={bulkImporting || !bulkCatSlug || !bulkCsvText.trim()}>
              {bulkImporting ? 'Importing...' : 'Import Equipment'}
            </Button>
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

      <Dialog open={openAddStaff} onClose={closeStaffModal} fullWidth maxWidth="xs">
        <form onSubmit={handleAddBusinessStaff}>
          <DialogTitle fontWeight={800}>
            {editingStaffId ? 'Edit Staff' : 'Add Staff'} — {detailsData?.business?.name}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {bizStaffError && <Alert severity="error">{bizStaffError}</Alert>}
              <TextField
                required
                label="Staff Name *"
                value={bizStaffForm.name}
                onChange={(e) => {
                  setBizStaffError('');
                  setBizStaffForm({ ...bizStaffForm, name: e.target.value });
                }}
              />
              <TextField
                required
                label="Phone Number *"
                value={bizStaffForm.phone}
                onChange={(e) => {
                  setBizStaffError('');
                  setBizStaffForm({ ...bizStaffForm, phone: e.target.value });
                }}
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
                onChange={(e) => {
                  setBizStaffError('');
                  setBizStaffForm({ ...bizStaffForm, password: e.target.value });
                }}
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
            <Button onClick={closeStaffModal} variant="outlined" disabled={bizStaffSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={bizStaffSaving}>
              {bizStaffSaving ? 'Saving...' : editingStaffId ? 'Update Staff' : 'Add Staff'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={branchModalOpen} onClose={closeBranchModal} fullWidth maxWidth="xs">
        <form onSubmit={handleSaveBranch}>
          <DialogTitle fontWeight={800}>{branchForm._editId ? 'Edit Branch' : 'Add Branch / Yard'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={1.5}>
              {branchErr && <Alert severity="error">{branchErr}</Alert>}
              <TextField
                required
                label="Branch Name *"
                value={branchForm.name}
                onChange={(e) => {
                  setBranchErr('');
                  setBranchForm((p) => ({ ...p, name: e.target.value }));
                }}
              />
              <TextField
                label="Phone (Optional)"
                value={branchForm.phone}
                onChange={(e) => {
                  setBranchErr('');
                  setBranchForm((p) => ({ ...p, phone: e.target.value }));
                }}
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
            <Button onClick={closeBranchModal} disabled={branchSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={branchSaving}>
              {branchSaving ? 'Saving...' : branchForm._editId ? 'Update Branch' : 'Save Branch'}
            </Button>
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
