import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid2 as Grid,
  MenuItem,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  ArrowDownward as ArrowDownIcon,
  ArrowUpward as ArrowUpIcon,
} from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { BulkActionBar } from '../components/BulkActionBar.jsx';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { SoftIconActions, StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

export function CategoriesPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState([]);

  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    name: '',
    nameTa: '',
    slug: '',
    description: '',
    isLaunchFocus: false,
    isActive: true,
    requiresMeterFuel: false,
    enabledRentalUnits: ['day', 'hour'],
    subcategories: [],
    attributes: [],
    bookingAttributes: [],
  });
  const [newBookingAttr, setNewBookingAttr] = useState({ label: '', type: 'text', required: false });
  const [editingSubcatIdx, setEditingSubcatIdx] = useState(null);
  const [newSubcat, setNewSubcat] = useState({ name: '', nameTa: '', isActive: true });
  const [fieldTab, setFieldTab] = useState('equipment');
  const [fieldScope, setFieldScope] = useState('category'); // 'category' or subcategory slug
  const [editingAttrIdx, setEditingAttrIdx] = useState(null);
  const [newAttr, setNewAttr] = useState({
    label: '',
    type: 'text',
    unit: '',
    optionsText: '',
    required: false,
    errorMessage: '',
    isActive: true,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState(null);

  const load = () => {
    adminApi
      .get('/admin/categories', {
        params: { page: page + 1, limit: rowsPerPage, status: statusFilter, search },
      })
      .then((res) => {
        setCategories(res.data.categories || []);
        setTotal(res.data.pagination?.total || 0);
      });
  };

  useEffect(() => {
    load();
  }, [page, rowsPerPage, statusFilter, search]);

  const openCreate = () => {
    setEditingId(null);
    setErrors({});
    setFieldScope('category');
    setEditingAttrIdx(null);
    setEditingSubcatIdx(null);
    setNewSubcat({ name: '', nameTa: '', isActive: true });
    setNewAttr({ label: '', type: 'text', unit: '', optionsText: '', required: false, errorMessage: '', isActive: true });
    setForm({
      name: '',
      nameTa: '',
      slug: '',
      description: '',
      isLaunchFocus: false,
      isActive: true,
      requiresMeterFuel: false,
      enabledRentalUnits: ['day', 'hour'],
      subcategories: [],
      attributes: [],
    });
    setOpenModal(true);
  };

  const openEdit = (cat) => {
    setEditingId(cat._id);
    setErrors({});
    setFieldScope('category');
    setEditingAttrIdx(null);
    setEditingSubcatIdx(null);
    setNewSubcat({ name: '', nameTa: '', isActive: true });
    setNewAttr({ label: '', type: 'text', unit: '', optionsText: '', required: false, errorMessage: '', isActive: true });
    setForm({
      name: cat.name,
      nameTa: cat.nameTa || '',
      slug: cat.slug,
      description: cat.description || '',
      isLaunchFocus: !!cat.isLaunchFocus,
      isActive: cat.isActive !== false,
      requiresMeterFuel: !!cat.requiresMeterFuel,
      enabledRentalUnits: cat.enabledRentalUnits || ['day', 'hour'],
      subcategories: cat.subcategories || [],
      attributes: cat.attributes || [],
      bookingAttributes: cat.bookingAttributes || [],
    });
    setOpenModal(true);
  };

  const toggleUnit = (unit) => {
    const cur = form.enabledRentalUnits || [];
    setForm({
      ...form,
      enabledRentalUnits: cur.includes(unit) ? cur.filter((u) => u !== unit) : [...cur, unit],
    });
  };

  const addSubcategory = () => {
    if (!newSubcat.name.trim()) {
      setErrors((prev) => ({ ...prev, subcatName: 'Please enter a subcategory name' }));
      return;
    }
    const existing = editingSubcatIdx !== null ? form.subcategories?.[editingSubcatIdx] : null;
    const slug = existing?.slug || newSubcat.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const built = {
      name: newSubcat.name.trim(),
      nameTa: (newSubcat.nameTa || '').trim(),
      slug,
      isActive: newSubcat.isActive !== false,
      attributes: existing?.attributes || [],
    };
    if (editingSubcatIdx !== null) {
      const next = [...(form.subcategories || [])];
      next[editingSubcatIdx] = built;
      setForm({ ...form, subcategories: next });
      setEditingSubcatIdx(null);
    } else {
      setForm({ ...form, subcategories: [...(form.subcategories || []), built] });
    }
    setErrors((prev) => ({ ...prev, subcatName: '' }));
    setNewSubcat({ name: '', nameTa: '', isActive: true });
  };

  const getScopedAttributes = () => {
    if (fieldScope === 'category') return form.attributes || [];
    const sub = (form.subcategories || []).find((s) => s.slug === fieldScope);
    return sub?.attributes || [];
  };

  const setScopedAttributes = (nextAttrs) => {
    if (fieldScope === 'category') {
      setForm({ ...form, attributes: nextAttrs });
    } else {
      setForm({
        ...form,
        subcategories: (form.subcategories || []).map((s) =>
          s.slug === fieldScope ? { ...s, attributes: nextAttrs } : s
        ),
      });
    }
  };

  const copyCategoryFieldsToSub = () => {
    if (fieldScope === 'category') return;
    const copied = (form.attributes || []).map((a, idx) => ({ ...a, displayOrder: idx }));
    setScopedAttributes(copied);
  };

  const addAttribute = () => {
    if (!newAttr.label.trim()) {
      setErrors((prev) => ({ ...prev, attrLabel: 'Please enter a field label before adding' }));
      return;
    }
    const curAttrs = getScopedAttributes();
    const existing = editingAttrIdx !== null ? curAttrs[editingAttrIdx] : null;
    const key = existing?.key || newAttr.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const options =
      newAttr.type === 'dropdown' || newAttr.type === 'multi_select'
        ? newAttr.optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const builtAttr = {
      key,
      label: newAttr.label.trim(),
      type: newAttr.type,
      unit: newAttr.unit.trim(),
      options,
      required: newAttr.required,
      errorMessage: newAttr.errorMessage.trim(),
      isActive: newAttr.isActive !== false,
      displayOrder: editingAttrIdx !== null ? editingAttrIdx : curAttrs.length,
    };
    if (editingAttrIdx !== null) {
      const next = [...curAttrs];
      next[editingAttrIdx] = builtAttr;
      setScopedAttributes(next);
      setEditingAttrIdx(null);
    } else {
      setScopedAttributes([...curAttrs, builtAttr]);
    }
    setErrors((prev) => ({ ...prev, attrLabel: '' }));
    setNewAttr({ label: '', type: 'text', unit: '', optionsText: '', required: false, errorMessage: '', isActive: true });
  };

  const editAttribute = (attr, idx) => {
    setEditingAttrIdx(idx);
    setNewAttr({
      label: attr.label || '',
      type: attr.type || 'text',
      unit: attr.unit || '',
      optionsText: (attr.options || []).join(', '),
      required: !!attr.required,
      errorMessage: attr.errorMessage || '',
      isActive: attr.isActive !== false,
    });
  };

  const moveAttribute = (idx, dir) => {
    const list = [...getScopedAttributes()];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    setScopedAttributes(list.map((a, i) => ({ ...a, displayOrder: i })));
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      nextErrors.name = 'Category name is compulsory (minimum 2 characters)';
    }
    if (!form.slug.trim()) {
      nextErrors.slug = 'URL slug is compulsory (e.g. vehicles-car-rental)';
    }
    if (!(form.enabledRentalUnits || []).length) {
      nextErrors.units = 'Please select at least one rental unit';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!validate() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await adminApi.patch(`/admin/categories/${editingId}`, form);
      } else {
        await adminApi.post('/admin/categories', form);
      }
      setOpenModal(false);
      load();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        submit: err.response?.data?.error || 'Category slug already exists or could not be saved',
      }));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (cat, isActive) => {
    await adminApi.patch(`/admin/categories/${cat._id}`, { isActive });
    load();
  };

  const downloadTemplate = async (cat) => {
    const res = await adminApi.get(`/admin/categories/${cat.slug}/template`);
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.data.filename || `${cat.slug}-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    await adminApi.delete(`/admin/categories/${deleteTarget._id}`);
    setDeleteTarget(null);
    load();
  };

  const handleBulkAction = async (action) => {
    await adminApi.post('/admin/categories/bulk-action', { ids: selected, action });
    setSelected([]);
    setBulkDeleteOpen(false);
    load();
  };

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                size="small"
                placeholder="Search categories..."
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
                sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 130 } }}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="active">Enabled</MenuItem>
                <MenuItem value="disabled">Disabled</MenuItem>
              </TextField>
            </Stack>

            <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
              Add Category
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <BulkActionBar
        selectedCount={selected.length}
        onClear={() => setSelected([])}
        onEnable={() => handleBulkAction('enable')}
        onDisable={() => handleBulkAction('disable')}
        onDelete={() => setBulkDeleteOpen(true)}
      />

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={categories.length > 0 && selected.length === categories.length}
                    indeterminate={selected.length > 0 && selected.length < categories.length}
                    onChange={(e) => setSelected(e.target.checked ? categories.map((c) => c._id) : [])}
                  />
                </TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Rental Units</TableCell>
                <TableCell>Dynamic Fields</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {categories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary" fontWeight={600}>
                      No data found
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                categories.map((cat) => {
                  const enabled = cat.isActive !== false;
                  return (
                  <TableRow key={cat._id} hover selected={selected.includes(cat._id)}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={selected.includes(cat._id)}
                        onChange={() =>
                          setSelected((prev) =>
                            prev.includes(cat._id) ? prev.filter((x) => x !== cat._id) : [...prev, cat._id]
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>
                        {cat.name} {cat.nameTa ? `(${cat.nameTa})` : ''}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">{cat.slug}</Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {(cat.enabledRentalUnits || []).map((u) => (
                          <Chip key={u} size="small" label={u} variant="outlined" />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={`${(cat.attributes || []).filter((a) => a.isActive !== false).length}/${cat.attributes?.length || 0} active`}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={enabled ? 'enabled' : 'disabled'} />
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                        <Button size="small" variant="outlined" onClick={() => downloadTemplate(cat)}>
                          CSV Template
                        </Button>
                        <StatusActionButtons
                          status={enabled ? 'active' : 'disabled'}
                          onSuspend={() =>
                            setStatusConfirm({
                              cat,
                              isActive: false,
                              title: `Disable "${cat.name}"?`,
                              message: 'This category will be hidden from new equipment forms.',
                              confirmText: 'Disable',
                              variant: 'warning',
                            })
                          }
                          onActivate={() =>
                            setStatusConfirm({
                              cat,
                              isActive: true,
                              title: `Enable "${cat.name}"?`,
                              message: 'Make this category available in the Owner Mobile App?',
                              confirmText: 'Enable',
                              variant: 'success',
                            })
                          }
                        />
                        <SoftIconActions
                          onEdit={() => openEdit(cat)}
                          onDelete={() => setDeleteTarget(cat)}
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

      {/* Large Responsive Category Form */}
      <Dialog
        open={openModal}
        onClose={() => setOpenModal(false)}
        fullWidth
        maxWidth="md"
        fullScreen={isMobile}
      >
        <form noValidate onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800, fontSize: '1.25rem' }}>
            {editingId ? 'Edit Category & Dynamic Fields' : 'Create Category & Dynamic Fields'}
          </DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={3}>
              {errors.submit && <Alert severity="error">{errors.submit}</Alert>}
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label="Category Name *"
                    error={!!errors.name}
                    helperText={errors.name || 'Shown to rental owners in the mobile app'}
                    value={form.name}
                    onChange={(e) => {
                      setErrors({ ...errors, name: '' });
                      setForm({
                        ...form,
                        name: e.target.value,
                        slug: editingId
                          ? form.slug
                          : e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                      });
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label="Tamil Name (தமிழ் பெயர்)"
                    value={form.nameTa}
                    onChange={(e) => setForm({ ...form, nameTa: e.target.value })}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label="Category Slug *"
                    error={!!errors.slug}
                    helperText={errors.slug}
                    value={form.slug}
                    onChange={(e) => {
                      setErrors({ ...errors, slug: '' });
                      setForm({ ...form, slug: e.target.value });
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    fullWidth
                    label="Description"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </Grid>
              </Grid>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.isLaunchFocus}
                      onChange={(e) => setForm({ ...form, isLaunchFocus: e.target.checked })}
                    />
                  }
                  label="Mark as Launch Focus Category"
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={!!form.requiresMeterFuel}
                      onChange={(e) => setForm({ ...form, requiresMeterFuel: e.target.checked })}
                    />
                  }
                  label="Requires Meter & Fuel on Dispatch/Return"
                />
              </Stack>

              <Divider />

              <Box>
                <Typography variant="subtitle1" fontWeight={700} mb={1}>
                  Enabled Rental Units *
                </Typography>
                {errors.units && (
                  <Alert severity="error" sx={{ mb: 1.5 }}>
                    {errors.units}
                  </Alert>
                )}
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {['hour', 'day', 'week', 'month', 'acre', 'quantity'].map((u) => (
                    <Chip
                      key={u}
                      label={u.toUpperCase()}
                      clickable
                      color={(form.enabledRentalUnits || []).includes(u) ? 'primary' : 'default'}
                      variant={(form.enabledRentalUnits || []).includes(u) ? 'filled' : 'outlined'}
                      onClick={() => {
                        setErrors({ ...errors, units: '' });
                        toggleUnit(u);
                      }}
                    />
                  ))}
                </Stack>
              </Box>

              <Divider />

              <Box>
                <Typography variant="subtitle1" fontWeight={700} mb={1}>
                  Subcategories ({form.subcategories?.length || 0})
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1.5}>
                  {(form.subcategories || []).map((sub, sIdx) => (
                    <Chip
                      key={sub.slug + sIdx}
                      label={`${sub.name}${sub.attributes?.length ? ` (${sub.attributes.length})` : ''}${sub.isActive === false ? ' (Off)' : ''}`}
                      variant={sub.isActive === false ? 'outlined' : 'filled'}
                      color={fieldScope === sub.slug ? 'primary' : sub.isActive === false ? 'default' : 'secondary'}
                      onClick={() => {
                        setEditingSubcatIdx(sIdx);
                        setFieldScope(sub.slug);
                        setEditingAttrIdx(null);
                        setNewSubcat({
                          name: sub.name || '',
                          nameTa: sub.nameTa || '',
                          isActive: sub.isActive !== false,
                        });
                      }}
                      onDelete={() => {
                        if (fieldScope === sub.slug) setFieldScope('category');
                        setForm({ ...form, subcategories: form.subcategories.filter((_, i) => i !== sIdx) });
                      }}
                    />
                  ))}
                </Stack>
                <Grid container spacing={1.5} alignItems="center" mb={1}>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Subcategory Name"
                      placeholder="e.g. Excavators, SUV"
                      error={!!errors.subcatName}
                      helperText={errors.subcatName}
                      value={newSubcat.name}
                      onChange={(e) => {
                        setErrors({ ...errors, subcatName: '' });
                        setNewSubcat({ ...newSubcat, name: e.target.value });
                      }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Tamil Name (optional)"
                      value={newSubcat.nameTa}
                      onChange={(e) => setNewSubcat({ ...newSubcat, nameTa: e.target.value })}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Stack direction="row" spacing={1}>
                      <Button variant="outlined" size="small" onClick={addSubcategory}>
                        {editingSubcatIdx !== null ? 'Update' : '+ Add'}
                      </Button>
                      {editingSubcatIdx !== null && (
                        <Button
                          size="small"
                          onClick={() => {
                            setEditingSubcatIdx(null);
                            setNewSubcat({ name: '', nameTa: '', isActive: true });
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                    </Stack>
                  </Grid>
                </Grid>
              </Box>

              <Divider />

              <Box>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} mb={1.5}>
                  <Typography variant="subtitle1" fontWeight={700}>
                    Dynamic Fields ({getScopedAttributes().filter((a) => a.isActive !== false).length} active / {getScopedAttributes().length} total)
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TextField
                      select
                      size="small"
                      label="Configure Fields For"
                      value={fieldScope}
                      onChange={(e) => {
                        setFieldScope(e.target.value);
                        setEditingAttrIdx(null);
                      }}
                      sx={{ minWidth: 220 }}
                    >
                      <MenuItem value="category">Category Default Fields</MenuItem>
                      {(form.subcategories || []).map((sub) => (
                        <MenuItem key={sub.slug} value={sub.slug}>
                          Product: {sub.name} ({sub.attributes?.length || 0} fields)
                        </MenuItem>
                      ))}
                    </TextField>
                    {fieldScope !== 'category' && (
                      <Button size="small" variant="outlined" onClick={copyCategoryFieldsToSub}>
                        Copy Category Fields
                      </Button>
                    )}
                  </Stack>
                </Stack>
                {fieldScope !== 'category' && getScopedAttributes().length === 0 && (
                  <Alert severity="info" sx={{ mb: 1.5 }}>
                    No product-specific fields set yet for this product — it currently inherits the Category Default Fields. Add fields below or click &quot;Copy Category Fields&quot; to customize!
                  </Alert>
                )}
                <Stack spacing={1} mb={2}>
                  {getScopedAttributes().map((a, idx) => {
                    const attrEnabled = a.isActive !== false;
                    return (
                    <Stack
                      key={a.key + idx}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{
                        p: 1.2,
                        px: 1.8,
                        borderRadius: 2.5,
                        bgcolor: 'background.default',
                        border: '1px solid',
                        borderColor: 'divider',
                        opacity: attrEnabled ? 1 : 0.6,
                      }}
                    >
                      <div>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="body2" fontWeight={700}>
                            {a.label} {a.required ? '• Compulsory' : ''}
                          </Typography>
                          <Chip
                            size="small"
                            label={attrEnabled ? 'Enabled' : 'Disabled'}
                            color={attrEnabled ? 'success' : 'default'}
                            variant="outlined"
                            sx={{ height: 20, fontSize: 11 }}
                          />
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          Type: {a.type}
                          {a.unit ? ` • Unit: ${a.unit}` : ''}
                          {a.options?.length ? ` • Options: ${a.options.join(', ')}` : ''}
                          {a.errorMessage ? ` • Msg: "${a.errorMessage}"` : ''}
                        </Typography>
                      </div>
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <Button
                          size="small"
                          sx={{ minWidth: 28, p: 0.5 }}
                          disabled={idx === 0}
                          onClick={() => moveAttribute(idx, -1)}
                        >
                          <ArrowUpIcon fontSize="small" />
                        </Button>
                        <Button
                          size="small"
                          sx={{ minWidth: 28, p: 0.5 }}
                          disabled={idx === getScopedAttributes().length - 1}
                          onClick={() => moveAttribute(idx, 1)}
                        >
                          <ArrowDownIcon fontSize="small" />
                        </Button>
                        <Switch
                          size="small"
                          checked={attrEnabled}
                          onChange={(e) => {
                            const updated = getScopedAttributes().map((item, i) =>
                              i === idx ? { ...item, isActive: e.target.checked } : item
                            );
                            setScopedAttributes(updated);
                          }}
                        />
                        <SoftIconActions
                          onEdit={() => editAttribute(a, idx)}
                          onDelete={() =>
                            setScopedAttributes(getScopedAttributes().filter((_, i) => i !== idx))
                          }
                        />
                      </Stack>
                    </Stack>
                    );
                  })}
                </Stack>

                <Box sx={{ p: 2.5, bgcolor: 'background.default', borderRadius: 3, border: '1px solid', borderColor: 'divider' }}>
                  <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
                    {editingAttrIdx !== null ? 'Edit Field' : 'Add New Field for This Category'}
                  </Typography>
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 5 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label="Field Label *"
                        placeholder="e.g. Fuel Type, Odometer"
                        error={!!errors.attrLabel}
                        helperText={errors.attrLabel}
                        value={newAttr.label}
                        onChange={(e) => {
                          setErrors({ ...errors, attrLabel: '' });
                          setNewAttr({ ...newAttr, label: e.target.value });
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        label="Field Type"
                        value={newAttr.type}
                        onChange={(e) => setNewAttr({ ...newAttr, type: e.target.value })}
                      >
                        <MenuItem value="text">Text</MenuItem>
                        <MenuItem value="number">Number</MenuItem>
                        <MenuItem value="decimal">Decimal</MenuItem>
                        <MenuItem value="dropdown">Dropdown</MenuItem>
                        <MenuItem value="multi_select">Multi-Select</MenuItem>
                        <MenuItem value="boolean">Yes / No Switch</MenuItem>
                        <MenuItem value="date">Date</MenuItem>
                      </TextField>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 3 }}>
                      <TextField
                        fullWidth
                        size="small"
                        label="Unit (optional)"
                        placeholder="km, hrs"
                        value={newAttr.unit}
                        onChange={(e) => setNewAttr({ ...newAttr, unit: e.target.value })}
                      />
                    </Grid>

                    {(newAttr.type === 'dropdown' || newAttr.type === 'multi_select') && (
                      <Grid size={{ xs: 12 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Options (comma separated)"
                          placeholder="Petrol, Diesel, EV"
                          value={newAttr.optionsText}
                          onChange={(e) => setNewAttr({ ...newAttr, optionsText: e.target.value })}
                        />
                      </Grid>
                    )}

                    <Grid size={{ xs: 12, sm: 4 }}>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={newAttr.required}
                            onChange={(e) => setNewAttr({ ...newAttr, required: e.target.checked })}
                          />
                        }
                        label="Compulsory Field"
                      />
                    </Grid>
                    {newAttr.required && (
                      <Grid size={{ xs: 12, sm: 8 }}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Custom Validation Message"
                          placeholder="e.g. Please select Fuel Type for this car"
                          value={newAttr.errorMessage}
                          onChange={(e) => setNewAttr({ ...newAttr, errorMessage: e.target.value })}
                        />
                      </Grid>
                    )}
                    <Grid size={{ xs: 12 }}>
                      <Stack direction="row" spacing={1}>
                        <Button variant="outlined" onClick={addAttribute}>
                          {editingAttrIdx !== null ? 'Update Field' : '+ Add Field to Category'}
                        </Button>
                        {editingAttrIdx !== null && (
                          <Button
                            size="small"
                            onClick={() => {
                              setEditingAttrIdx(null);
                              setNewAttr({ label: '', type: 'text', unit: '', optionsText: '', required: false, errorMessage: '', isActive: true });
                            }}
                          >
                            Cancel Edit
                          </Button>
                        )}
                      </Stack>
                    </Grid>
                  </Grid>
                </Box>
              </Box>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={() => setOpenModal(false)} variant="outlined" size="large" disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={saving}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
            >
              {saving ? 'Saving...' : 'Save Category'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete Category"
        message={`Delete category "${deleteTarget?.name}"?`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        title="Bulk Delete Categories"
        message={`Delete ${selected.length} selected category(ies)?`}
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
          await setActive(statusConfirm.cat, statusConfirm.isActive);
          setStatusConfirm(null);
        }}
      />
    </Stack>
  );
}
