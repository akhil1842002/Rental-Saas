import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid2 as Grid,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { SoftIconActions, StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

const formatINR = (paise = 0) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    (Number(paise) || 0) / 100
  );

const formatPaiseInput = (paise) => {
  const n = Number(paise || 0);
  return Number.isFinite(n) ? (n / 100).toFixed(2).replace(/\.00$/, '') : '0';
};

export function PlansPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [plans, setPlans] = useState([]);
  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [errors, setErrors] = useState({});
  const [slugTouched, setSlugTouched] = useState(false);
  const savedPaidPricesRef = useRef({ monthlyRupees: '199', annualRupees: '1999' });
  const [form, setForm] = useState({
    name: '',
    slug: '',
    isFreeTrial: false,
    monthlyRupees: '199',
    annualRupees: '1999',
    trialDays: '0',
    maxEquipment: '10',
    maxAssets: '25',
    maxStaff: '1',
    maxBranches: '1',
    featuresText: '',
  });

  const load = () => {
    adminApi.get('/admin/plans').then((res) => {
      const list = [...(res.data.plans || [])].sort(
        (a, b) => (a.monthlyPricePaise || 0) - (b.monthlyPricePaise || 0)
      );
      setPlans(list);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const [saving, setSaving] = useState(false);

  const closeModal = () => {
    if (saving) return;
    setOpenModal(false);
    setEditingId(null);
    setErrors({});
    setSlugTouched(false);
  };

  const openCreate = () => {
    setEditingId(null);
    setErrors({});
    setSlugTouched(false);
    savedPaidPricesRef.current = { monthlyRupees: '199', annualRupees: '1999' };
    setForm({
      name: '',
      slug: '',
      isFreeTrial: false,
      monthlyRupees: '199',
      annualRupees: '1999',
      trialDays: '0',
      maxEquipment: '10',
      maxAssets: '25',
      maxStaff: '1',
      maxBranches: '1',
      featuresText: 'Fast Bookings (Walk-in & Load/Fixed)\nConflict-free Calendar\nPDF Bills (WhatsApp & SMS)\nTamil, English & Malayalam',
    });
    setOpenModal(true);
  };

  const openCreateFreeTrial = () => {
    setEditingId(null);
    setErrors({});
    setSlugTouched(true);
    savedPaidPricesRef.current = { monthlyRupees: '199', annualRupees: '1999' };
    setForm({
      name: 'Free Trial',
      slug: 'free-trial',
      isFreeTrial: true,
      monthlyRupees: '0',
      annualRupees: '0',
      trialDays: '14',
      maxEquipment: '10',
      maxAssets: '30',
      maxStaff: '2',
      maxBranches: '1',
      featuresText: '14 Days Free Trial\nFast Phone Bookings\nWhatsApp Bills\nTamil & English',
    });
    setOpenModal(true);
  };

  const openEdit = (p) => {
    setEditingId(p._id);
    setErrors({});
    setSlugTouched(true);
    const isFree = (p.monthlyPricePaise || 0) === 0 && (p.annualPricePaise || 0) === 0;
    const monthlyVal = isFree ? '0' : formatPaiseInput(p.monthlyPricePaise || 0);
    const annualVal = isFree ? '0' : formatPaiseInput(p.annualPricePaise || 0);
    savedPaidPricesRef.current = isFree
      ? { monthlyRupees: '199', annualRupees: '1999' }
      : { monthlyRupees: monthlyVal, annualRupees: annualVal };
    setForm({
      name: p.name,
      slug: p.slug,
      isFreeTrial: isFree,
      monthlyRupees: monthlyVal,
      annualRupees: annualVal,
      trialDays: String(p.trialDays ?? 14),
      maxEquipment: String(p.limits?.maxEquipment ?? 25),
      maxAssets: String(p.limits?.maxAssets ?? 25),
      maxStaff: String(p.limits?.maxStaff ?? 3),
      maxBranches: String(p.limits?.maxBranches ?? 1),
      featuresText: (p.features || []).join('\n'),
    });
    setOpenModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.name.trim()) errs.name = 'Plan name is compulsory';
    if (!form.slug.trim() || form.slug.trim().length < 2) errs.slug = 'Plan slug is compulsory (min 2 chars)';
    if (!form.isFreeTrial) {
      const mVal = String(form.monthlyRupees ?? '').trim();
      const mNum = mVal === '' ? NaN : Number(mVal);
      if (!Number.isFinite(mNum) || mNum <= 0) {
        errs.monthlyRupees = 'Enter monthly price greater than 0';
      }
      const aVal = String(form.annualRupees ?? '').trim();
      const aNum = aVal === '' ? NaN : Number(aVal);
      if (!Number.isFinite(aNum) || aNum < 0) {
        errs.annualRupees = 'Enter a valid annual price (0 or more)';
      }
    } else {
      const tVal = String(form.trialDays ?? '').trim();
      const tNum = tVal === '' ? NaN : Number(tVal);
      if (!Number.isFinite(tNum) || !Number.isInteger(tNum) || tNum < 1) {
        errs.trialDays = 'Trial days must be a whole number of at least 1';
      }
    }
    const validateLimit = (key, label) => {
      const raw = String(form[key] ?? '').trim();
      const num = raw === '' ? NaN : Number(raw);
      if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
        errs[key] = `${label} must be at least 1`;
      }
    };
    validateLimit('maxEquipment', 'Max equipment');
    validateLimit('maxAssets', 'Max units');
    validateLimit('maxStaff', 'Max staff');
    validateLimit('maxBranches', 'Max branches');
    setErrors(errs);
    if (Object.keys(errs).length || saving) return;

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      monthlyPricePaise: form.isFreeTrial ? 0 : Math.round(Number(form.monthlyRupees) * 100),
      annualPricePaise: form.isFreeTrial ? 0 : Math.round(Number(form.annualRupees) * 100),
      trialDays: form.isFreeTrial ? Number(form.trialDays) : 0,
      limits: {
        maxEquipment: Number(form.maxEquipment),
        maxAssets: Number(form.maxAssets),
        maxStaff: Number(form.maxStaff),
        maxBranches: Number(form.maxBranches),
      },
      features: form.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    setSaving(true);
    try {
      if (editingId) {
        await adminApi.patch(`/admin/plans/${editingId}`, payload);
      } else {
        await adminApi.post('/admin/plans', payload);
      }
      setOpenModal(false);
      setEditingId(null);
      setErrors({});
      setSlugTouched(false);
      load();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        submit: err.response?.data?.error || 'Could not save plan',
      }));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (p, isActive) => {
    await adminApi.patch(`/admin/plans/${p._id}`, { isActive });
    load();
  };

  const handleDelete = async () => {
    await adminApi.delete(`/admin/plans/${deleteTarget._id}`);
    setDeleteTarget(null);
    load();
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5}>
        <div>
          <Typography variant="h5" fontWeight={800}>
            Subscription Plans
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage pricing tiers, limits, trial days, and features
          </Typography>
        </div>
        <Stack direction="row" spacing={1}>
          {!plans.some((p) => p.isActive !== false && (p.monthlyPricePaise || 0) === 0 && (p.annualPricePaise || 0) === 0) && (
            <Button variant="outlined" color="success" startIcon={<AddIcon />} onClick={openCreateFreeTrial}>
              Add Free Trial Plan
            </Button>
          )}
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            New Plan
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={2.5}>
        {plans.map((p) => {
          const enabled = p.isActive !== false;
          return (
            <Grid key={p._id} size={{ xs: 12, sm: 6, md: 4 }}>
              <Card
                sx={{
                  height: '100%',
                  overflow: 'hidden',
                  opacity: enabled ? 1 : 0.72,
                  '&:hover': { transform: 'translateY(-3px)', boxShadow: '0 10px 25px -5px rgba(15,23,42,0.1)' },
                }}
              >
                <Box
                  sx={{
                    height: 5,
                    background: enabled ? 'linear-gradient(90deg, #4F46E5, #0D9488)' : '#CBD5E1',
                  }}
                />
                <CardContent sx={{ p: 3 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="h6" fontWeight={800}>{p.name}</Typography>
                      <StatusPill status={enabled ? 'active' : 'disabled'} />
                    </Stack>
                    <SoftIconActions onEdit={() => openEdit(p)} onDelete={() => setDeleteTarget(p)} />
                  </Stack>

                  <Typography variant="h3" fontWeight={800} mb={0.5} color="primary.main">
                    {(p.monthlyPricePaise || 0) === 0 && (p.annualPricePaise || 0) === 0 ? 'Free' : formatINR(p.monthlyPricePaise)}
                    <Typography component="span" variant="body2" color="text.secondary">
                      {(p.monthlyPricePaise || 0) === 0 && (p.annualPricePaise || 0) === 0
                        ? ` / ${p.trialDays ?? 14} days`
                        : ' / month'}
                    </Typography>
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                    {(p.monthlyPricePaise || 0) > 0 || (p.annualPricePaise || 0) > 0
                      ? `Annual: ${formatINR(p.annualPricePaise)} • `
                      : `${p.trialDays ?? 14}d trial • `}
                    {p.limits?.maxEquipment} equip • {p.limits?.maxAssets ?? '-'} units • {p.limits?.maxStaff} staff • {p.limits?.maxBranches} {Number(p.limits?.maxBranches) === 1 ? 'branch' : 'branches'}
                  </Typography>

                  <Stack spacing={0.6} mb={2.5}>
                    {(p.features || []).map((f, idx) => (
                      <Typography key={`${idx}-${f}`} variant="body2">• {f}</Typography>
                    ))}
                  </Stack>

                  <StatusActionButtons
                    status={enabled ? 'active' : 'disabled'}
                    onSuspend={() => setActive(p, false)}
                    onActivate={() => setActive(p, true)}
                  />
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Dialog
        open={openModal}
        onClose={closeModal}
        fullWidth
        maxWidth="md"
        fullScreen={isMobile}
      >
        <form noValidate onSubmit={handleSave}>
          <DialogTitle sx={{ fontWeight: 800, fontSize: '1.2rem' }}>
            {editingId ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
          </DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={2}>
              {errors.submit && (
                <Grid size={{ xs: 12 }}>
                  <Alert severity="error">{errors.submit}</Alert>
                </Grid>
              )}
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Plan Name *"
                  error={!!errors.name}
                  helperText={errors.name}
                  value={form.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setErrors({ ...errors, name: '', submit: '' });
                    setForm({
                      ...form,
                      name: nextName,
                      slug: editingId || slugTouched
                        ? form.slug
                        : nextName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
                    });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Plan Slug *"
                  error={!!errors.slug}
                  helperText={errors.slug}
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setErrors({ ...errors, slug: '', submit: '' });
                    setForm({ ...form, slug: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={!!form.isFreeTrial}
                      onChange={(e) => {
                        const isFree = e.target.checked;
                        setErrors({ ...errors, monthlyRupees: '', annualRupees: '', trialDays: '' });
                        if (isFree) {
                          savedPaidPricesRef.current = {
                            monthlyRupees: form.monthlyRupees,
                            annualRupees: form.annualRupees,
                          };
                          setForm({
                            ...form,
                            isFreeTrial: true,
                            monthlyRupees: '0',
                            annualRupees: '0',
                            trialDays: form.trialDays && Number(form.trialDays) >= 1 ? form.trialDays : '14',
                          });
                        } else {
                          setForm({
                            ...form,
                            isFreeTrial: false,
                            monthlyRupees: savedPaidPricesRef.current.monthlyRupees || '199',
                            annualRupees: savedPaidPricesRef.current.annualRupees || '1999',
                            trialDays: '0',
                          });
                        }
                      }}
                    />
                  }
                  label="Free Trial Plan (₹0 — shows as Free / Trial Days in mobile app)"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: form.isFreeTrial ? 4 : 6 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Monthly Price (₹)"
                  disabled={!!form.isFreeTrial}
                  error={!!errors.monthlyRupees}
                  helperText={errors.monthlyRupees}
                  value={form.monthlyRupees}
                  onChange={(e) => {
                    setErrors({ ...errors, monthlyRupees: '' });
                    setForm({ ...form, monthlyRupees: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: form.isFreeTrial ? 4 : 6 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Annual Price (₹)"
                  disabled={!!form.isFreeTrial}
                  error={!!errors.annualRupees}
                  helperText={errors.annualRupees}
                  value={form.annualRupees}
                  onChange={(e) => {
                    setErrors({ ...errors, annualRupees: '' });
                    setForm({ ...form, annualRupees: e.target.value });
                  }}
                />
              </Grid>
              {!!form.isFreeTrial && (
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    fullWidth
                    type="number"
                    label="Trial Days"
                    error={!!errors.trialDays}
                    helperText={errors.trialDays}
                    value={form.trialDays}
                    onChange={(e) => {
                      setErrors({ ...errors, trialDays: '' });
                      setForm({ ...form, trialDays: e.target.value });
                    }}
                  />
                </Grid>
              )}
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Equipment"
                  error={!!errors.maxEquipment}
                  helperText={errors.maxEquipment}
                  value={form.maxEquipment}
                  onChange={(e) => {
                    setErrors({ ...errors, maxEquipment: '' });
                    setForm({ ...form, maxEquipment: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Units (Serialized)"
                  error={!!errors.maxAssets}
                  helperText={errors.maxAssets}
                  value={form.maxAssets}
                  onChange={(e) => {
                    setErrors({ ...errors, maxAssets: '' });
                    setForm({ ...form, maxAssets: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Staff"
                  error={!!errors.maxStaff}
                  helperText={errors.maxStaff}
                  value={form.maxStaff}
                  onChange={(e) => {
                    setErrors({ ...errors, maxStaff: '' });
                    setForm({ ...form, maxStaff: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Branches"
                  error={!!errors.maxBranches}
                  helperText={errors.maxBranches}
                  value={form.maxBranches}
                  onChange={(e) => {
                    setErrors({ ...errors, maxBranches: '' });
                    setForm({ ...form, maxBranches: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  multiline
                  rows={4}
                  label="Plan Features (one per line)"
                  value={form.featuresText}
                  onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={closeModal} variant="outlined" size="large" disabled={saving}>Cancel</Button>
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={saving}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
            >
              {saving ? 'Saving...' : 'Save Plan'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete Plan"
        message={`Delete "${deleteTarget?.name}" plan?`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Stack>
  );
}
