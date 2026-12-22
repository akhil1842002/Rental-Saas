import { useEffect, useState } from 'react';
import {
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

export function PlansPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [plans, setPlans] = useState([]);
  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    name: '',
    slug: '',
    monthlyRupees: 499,
    annualRupees: 4990,
    trialDays: 14,
    maxEquipment: 25,
    maxAssets: 100,
    maxStaff: 3,
    maxBranches: 1,
    featuresText: '',
  });

  const load = () => {
    adminApi.get('/admin/plans').then((res) => setPlans(res.data.plans || []));
  };

  useEffect(() => {
    load();
  }, []);

  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setErrors({});
    setForm({
      name: '',
      slug: '',
      monthlyRupees: 499,
      annualRupees: 4990,
      trialDays: 0,
      maxEquipment: 25,
      maxAssets: 100,
      maxStaff: 3,
      maxBranches: 1,
      featuresText: 'Fast Phone Bookings\nWhatsApp Bills\nTamil & English UI',
    });
    setOpenModal(true);
  };

  const openCreateFreeTrial = () => {
    setEditingId(null);
    setErrors({});
    setForm({
      name: 'Free Trial',
      slug: 'free-trial',
      monthlyRupees: 0,
      annualRupees: 0,
      trialDays: 14,
      maxEquipment: 10,
      maxAssets: 50,
      maxStaff: 2,
      maxBranches: 1,
      featuresText: '14 Days Free Trial\nFast Phone Bookings\nWhatsApp Bills\nTamil & English',
    });
    setOpenModal(true);
  };

  const openEdit = (p) => {
    setEditingId(p._id);
    setErrors({});
    setForm({
      name: p.name,
      slug: p.slug,
      monthlyRupees: Math.round((p.monthlyPricePaise || 0) / 100),
      annualRupees: Math.round((p.annualPricePaise || 0) / 100),
      trialDays: p.trialDays ?? 14,
      maxEquipment: p.limits?.maxEquipment ?? 25,
      maxAssets: p.limits?.maxAssets ?? 100,
      maxStaff: p.limits?.maxStaff ?? 3,
      maxBranches: p.limits?.maxBranches ?? 1,
      featuresText: (p.features || []).join('\n'),
    });
    setOpenModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.name.trim()) errs.name = 'Plan name is compulsory';
    if (!form.slug.trim()) errs.slug = 'Plan slug is compulsory';
    setErrors(errs);
    if (Object.keys(errs).length || saving) return;

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      monthlyPricePaise: Math.round(Number(form.monthlyRupees || 0) * 100),
      annualPricePaise: Math.round(Number(form.annualRupees || 0) * 100),
      trialDays: Number(form.monthlyRupees || 0) === 0 ? Number(form.trialDays || 14) : 0,
      limits: {
        maxEquipment: Number(form.maxEquipment || 1),
        maxAssets: Number(form.maxAssets || 1),
        maxStaff: Number(form.maxStaff || 1),
        maxBranches: Number(form.maxBranches || 1),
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
      load();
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
          {!plans.some((p) => p.monthlyPricePaise === 0) && (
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
                    {p.monthlyPricePaise === 0 ? 'Free' : formatINR(p.monthlyPricePaise)}
                    <Typography component="span" variant="body2" color="text.secondary">
                      {p.monthlyPricePaise === 0 ? ` / ${p.trialDays || 14} days` : ' / month'}
                    </Typography>
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                    {p.monthlyPricePaise > 0
                      ? `Annual: ${formatINR(p.annualPricePaise)} • `
                      : `${p.trialDays || 14}d trial • `}
                    {p.limits?.maxEquipment} equip • {p.limits?.maxStaff} staff • {p.limits?.maxBranches} branches
                  </Typography>

                  <Stack spacing={0.6} mb={2.5}>
                    {(p.features || []).map((f) => (
                      <Typography key={f} variant="body2">• {f}</Typography>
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
        onClose={() => setOpenModal(false)}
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
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Plan Name *"
                  error={!!errors.name}
                  helperText={errors.name}
                  value={form.name}
                  onChange={(e) => {
                    setErrors({ ...errors, name: '' });
                    setForm({
                      ...form,
                      name: e.target.value,
                      slug: editingId ? form.slug : e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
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
                    setErrors({ ...errors, slug: '' });
                    setForm({ ...form, slug: e.target.value });
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={Number(form.monthlyRupees) === 0}
                      onChange={(e) => {
                        const isFree = e.target.checked;
                        setForm({
                          ...form,
                          monthlyRupees: isFree ? 0 : 499,
                          annualRupees: isFree ? 0 : 4990,
                          trialDays: isFree ? (Number(form.trialDays) || 14) : 0,
                        });
                      }}
                    />
                  }
                  label="Free Trial Plan (₹0 — shows as Free / Trial Days in mobile app)"
                />
              </Grid>
              <Grid size={{ xs: 12, sm: Number(form.monthlyRupees) === 0 ? 4 : 6 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Monthly Price (₹)"
                  disabled={Number(form.monthlyRupees) === 0}
                  value={form.monthlyRupees}
                  onChange={(e) => setForm({ ...form, monthlyRupees: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: Number(form.monthlyRupees) === 0 ? 4 : 6 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Annual Price (₹)"
                  disabled={Number(form.monthlyRupees) === 0}
                  value={form.annualRupees}
                  onChange={(e) => setForm({ ...form, annualRupees: e.target.value })}
                />
              </Grid>
              {Number(form.monthlyRupees) === 0 && (
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    fullWidth
                    type="number"
                    label="Trial Days"
                    value={form.trialDays}
                    onChange={(e) => setForm({ ...form, trialDays: e.target.value })}
                  />
                </Grid>
              )}
              <Grid size={{ xs: 6, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Equipment"
                  value={form.maxEquipment}
                  onChange={(e) => setForm({ ...form, maxEquipment: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Staff"
                  value={form.maxStaff}
                  onChange={(e) => setForm({ ...form, maxStaff: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Max Branches"
                  value={form.maxBranches}
                  onChange={(e) => setForm({ ...form, maxBranches: e.target.value })}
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
            <Button onClick={() => setOpenModal(false)} variant="outlined" size="large">Cancel</Button>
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
