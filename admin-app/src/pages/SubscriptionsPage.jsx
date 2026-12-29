import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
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
  Typography,
} from '@mui/material';
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

const formatINR = (paise = 0) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    (Number(paise) || 0) / 100
  );

const formatPaiseInput = (paise) => {
  if (paise === undefined || paise === null || paise === '') return '';
  const n = Number(paise);
  if (!Number.isFinite(n)) return '';
  return (n / 100).toFixed(2).replace(/\.00$/, '');
};

const formatDateTime = (value) => {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const toYmd = (value) => {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const isFreePlan = (plan) =>
  !!plan && (plan.monthlyPricePaise || 0) === 0 && (plan.annualPricePaise || 0) === 0;

const computeEndDate = (startYmd, cycle, trialDays = 14) => {
  const base = startYmd ? new Date(`${startYmd}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return '';
  if (cycle === 'annual') {
    const targetDay = base.getDate();
    base.setDate(1);
    base.setFullYear(base.getFullYear() + 1);
    const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    base.setDate(Math.min(targetDay, lastDay));
  } else if (cycle === 'trial') {
    const days = Math.max(1, Number(trialDays) || 14);
    base.setDate(base.getDate() + days);
  } else {
    const targetDay = base.getDate();
    base.setDate(1);
    base.setMonth(base.getMonth() + 1);
    const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    base.setDate(Math.min(targetDay, lastDay));
  }
  return toYmd(base);
};

export function SubscriptionsPage() {
  const [activeTab, setActiveTab] = useState(0); // 0 = Subscriptions, 1 = Refunds

  const [subscriptions, setSubscriptions] = useState([]);
  const [businesses, setBusinesses] = useState([]);
  const [plans, setPlans] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusFilter, setStatusFilter] = useState('all');

  const [refunds, setRefunds] = useState([]);
  const [refundTotal, setRefundTotal] = useState(0);
  const [refundPage, setRefundPage] = useState(0);
  const [refundRowsPerPage, setRefundRowsPerPage] = useState(10);

  const [statusConfirm, setStatusConfirm] = useState(null);
  const [refundConfirm, setRefundConfirm] = useState(null);
  const [refundAmountRupees, setRefundAmountRupees] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [refundErr, setRefundErr] = useState('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [approveRefundConfirm, setApproveRefundConfirm] = useState(null);
  const [editRefundTarget, setEditRefundTarget] = useState(null);
  const [editRefundStatus, setEditRefundStatus] = useState('processing');
  const [editRefundReason, setEditRefundReason] = useState('');
  const [editRefundErr, setEditRefundErr] = useState('');
  const [editRefundSaving, setEditRefundSaving] = useState(false);
  const [detailRefund, setDetailRefund] = useState(null);

  const [openManualModal, setOpenManualModal] = useState(false);
  const [manualMode, setManualMode] = useState('payment'); // 'payment' | 'update_only'
  const [manualSubId, setManualSubId] = useState(null);
  const [manualBusinessOption, setManualBusinessOption] = useState(null);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualErr, setManualErr] = useState('');
  const prevUpdateStatusRef = useRef('active');
  const [manualForm, setManualForm] = useState({
    businessId: '',
    planId: '',
    billingCycle: 'monthly',
    status: 'active',
    startDate: toYmd(),
    renewalDate: computeEndDate(toYmd(), 'monthly'),
    paidDate: toYmd(),
    amountRupees: '',
    method: 'upi',
    referenceNumber: '',
    notes: '',
  });

  useEffect(() => {
    adminApi.get('/admin/plans').then((r) => setPlans(r.data.plans || [])).catch(() => {});
    adminApi.get('/admin/businesses', { params: { limit: 500 } }).then((r) => setBusinesses(r.data.businesses || [])).catch(() => {});
  }, []);

  const closeManualModal = () => {
    if (manualSaving) return;
    setOpenManualModal(false);
    setManualSubId(null);
    setManualBusinessOption(null);
    setManualErr('');
  };

  const closeRefundModal = () => {
    if (refundSaving) return;
    setRefundConfirm(null);
    setRefundAmountRupees('');
    setRefundNotes('');
    setRefundErr('');
  };

  const closeEditRefundModal = () => {
    if (editRefundSaving) return;
    setEditRefundTarget(null);
    setEditRefundStatus('processing');
    setEditRefundReason('');
    setEditRefundErr('');
  };

  const openAddManualPayment = () => {
    const defPlan = plans.find((p) => p.monthlyPricePaise > 0) || plans[0];
    const today = toYmd();
    const defCycle = isFreePlan(defPlan) ? 'trial' : 'monthly';
    setManualMode('payment');
    setManualSubId(null);
    setManualBusinessOption(null);
    prevUpdateStatusRef.current = defCycle === 'trial' ? 'trialing' : 'active';
    setManualErr('');
    setManualForm({
      businessId: businesses[0]?._id || '',
      planId: defPlan?._id || '',
      billingCycle: defCycle,
      status: defCycle === 'trial' ? 'trialing' : 'active',
      startDate: today,
      renewalDate: computeEndDate(today, defCycle, defPlan?.trialDays || 14),
      paidDate: today,
      amountRupees: defCycle === 'trial' ? '0' : defPlan ? formatPaiseInput(defPlan.monthlyPricePaise || 0) : '',
      method: 'upi',
      referenceNumber: '',
      notes: '',
    });
    setOpenManualModal(true);
  };

  const openManageSub = (sub) => {
    const today = toYmd();
    const startStr = sub.startDate ? toYmd(sub.startDate) : today;
    const pObj = plans.find((p) => p._id === (sub.planId?._id || sub.planId));
    const cycle = sub.billingCycle || 'monthly';
    const endStr = sub.renewalDate
      ? toYmd(sub.renewalDate)
      : computeEndDate(startStr, cycle, pObj?.trialDays || 14);
    const hasSubAmount = sub.amountPaise !== undefined && sub.amountPaise !== null && Number(sub.amountPaise) >= 0;
    const defAmtPaise = hasSubAmount
      ? Number(sub.amountPaise)
      : cycle === 'annual'
        ? pObj?.annualPricePaise || 0
        : cycle === 'trial'
          ? 0
          : pObj?.monthlyPricePaise || 0;
    const currentStatus = sub.status || 'active';
    const defaultMode = ['active', 'trialing'].includes(currentStatus) ? 'payment' : 'update_only';
    prevUpdateStatusRef.current = currentStatus;
    setManualMode(defaultMode);
    setManualSubId(sub._id);
    setManualBusinessOption(
      sub.businessId && typeof sub.businessId === 'object' ? sub.businessId : null
    );
    setManualErr('');
    setManualForm({
      businessId: sub.businessId?._id || sub.businessId || '',
      planId: sub.planId?._id || sub.planId || pObj?._id || '',
      billingCycle: cycle,
      status: currentStatus,
      startDate: startStr,
      renewalDate: endStr,
      paidDate: today,
      amountRupees: formatPaiseInput(defAmtPaise),
      method: 'upi',
      referenceNumber: '',
      notes: '',
    });
    setOpenManualModal(true);
  };

  const saveManualSub = async (e) => {
    e.preventDefault();
    if (manualSaving) return;
    setManualErr('');
    if (!manualForm.businessId || !manualForm.planId) {
      setManualErr('Please select both business and plan.');
      return;
    }
    if (!manualForm.startDate || !manualForm.renewalDate) {
      setManualErr('Please select both start date and renewal/end date.');
      return;
    }
    if (manualForm.renewalDate < manualForm.startDate) {
      setManualErr('Renewal date cannot be before start date.');
      return;
    }
    const rawAmt = String(manualForm.amountRupees ?? '').trim();
    const rupees = rawAmt === '' ? NaN : Number(rawAmt);
    if (!Number.isFinite(rupees) || rupees < 0) {
      setManualErr('Enter a valid non-negative amount (₹).');
      return;
    }
    if (manualMode === 'payment' && manualForm.billingCycle !== 'trial' && rupees <= 0) {
      setManualErr('Payment amount must be greater than ₹0 for paid plans. Switch to "Free Trial" or "Update Plan / Dates Only" if no payment was collected.');
      return;
    }
    setManualSaving(true);
    try {
      if (manualMode === 'update_only' && manualSubId) {
        await adminApi.patch(`/admin/subscriptions/${manualSubId}`, {
          planId: manualForm.planId,
          billingCycle: manualForm.billingCycle,
          status: manualForm.status,
          startDate: manualForm.startDate,
          renewalDate: manualForm.renewalDate,
          amountPaise: Math.round(rupees * 100),
        });
      } else {
        await adminApi.post('/admin/subscriptions/manual-payment', {
          businessId: manualForm.businessId,
          planId: manualForm.planId,
          billingCycle: manualForm.billingCycle,
          status: manualForm.status === 'trialing' ? 'trialing' : 'active',
          startDate: manualForm.startDate,
          renewalDate: manualForm.renewalDate,
          paidDate: manualForm.paidDate || toYmd(),
          amountPaise: Math.round(rupees * 100),
          method: manualForm.method,
          referenceNumber: manualForm.referenceNumber.trim(),
          notes: manualForm.notes.trim(),
        });
      }
      setOpenManualModal(false);
      setManualSubId(null);
      setManualBusinessOption(null);
      setManualErr('');
      loadAll();
    } catch (err) {
      setManualErr(err.response?.data?.error || 'Could not save subscription update.');
    } finally {
      setManualSaving(false);
    }
  };

  const loadSubscriptions = (silent = false) => {
    adminApi
      .get('/admin/subscriptions', {
        params: { page: page + 1, limit: rowsPerPage, status: statusFilter },
        ...(silent ? { silent: true } : {}),
      })
      .then((res) => {
        setSubscriptions(res.data.subscriptions || []);
        setTotal(res.data.pagination?.total || 0);
      });
  };

  const loadRefunds = (silent = false) => {
    adminApi
      .get('/admin/refunds', {
        params: { page: refundPage + 1, limit: refundRowsPerPage },
        ...(silent ? { silent: true } : {}),
      })
      .then((res) => {
        setRefunds(res.data.refunds || []);
        setRefundTotal(res.data.pagination?.total || 0);
      });
  };

  const loadAll = () => {
    loadSubscriptions(false);
    loadRefunds(false);
  };

  useEffect(() => {
    loadSubscriptions(false);
  }, [page, rowsPerPage, statusFilter]);

  useEffect(() => {
    loadRefunds(false);
  }, [refundPage, refundRowsPerPage]);

  useEffect(() => {
    const timer = setInterval(() => {
      loadSubscriptions(true);
      loadRefunds(true);
    }, 15000);
    const onFocus = () => {
      loadSubscriptions(true);
      loadRefunds(true);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [page, rowsPerPage, statusFilter, refundPage, refundRowsPerPage]);

  const extend30Days = async (id) => {
    await adminApi.patch(`/admin/subscriptions/${id}`, { extendDays: 30, status: 'active' });
    loadAll();
  };

  const setSubStatus = async (s, status) => {
    await adminApi.patch(`/admin/subscriptions/${s._id}`, { status });
    loadAll();
  };

  const issueRefund = async (s) => {
    if (refundSaving || !s) return;
    setRefundErr('');
    const maxRefundPaise = (s.amountPaise || 0) > 0 ? s.amountPaise : s.planId?.monthlyPricePaise || 0;
    const maxRefundRupees = maxRefundPaise / 100;
    const rawAmt = String(refundAmountRupees ?? '').trim();
    const rupees = rawAmt === '' ? NaN : Number(rawAmt);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      setRefundErr('Enter a valid refund amount greater than ₹0.');
      return;
    }
    if (maxRefundRupees > 0 && rupees > maxRefundRupees + 0.001) {
      setRefundErr(`Refund amount cannot exceed ₹${formatPaiseInput(maxRefundPaise)}.`);
      return;
    }
    setRefundSaving(true);
    try {
      await adminApi.post(`/admin/subscriptions/${s._id}/refund`, {
        amountPaise: Math.round(rupees * 100),
        notes: refundNotes.trim() || 'Refund issued by Super Admin',
      });
      setRefundConfirm(null);
      setRefundAmountRupees('');
      setRefundNotes('');
      setRefundErr('');
      loadAll();
    } catch (err) {
      setRefundErr(err.response?.data?.error || 'Could not issue refund.');
    } finally {
      setRefundSaving(false);
    }
  };

  const approveRefund = async (r) => {
    await adminApi.post(`/admin/refunds/${r._id}/approve`);
    loadAll();
  };

  const openEditRefund = (r) => {
    setEditRefundTarget(r);
    setEditRefundStatus(r.status || 'pending');
    setEditRefundReason(r.adminReason || '');
    setEditRefundErr('');
  };

  const saveRefundUpdate = async () => {
    if (!editRefundTarget || editRefundSaving) return;
    setEditRefundErr('');
    setEditRefundSaving(true);
    try {
      await adminApi.patch(`/admin/refunds/${editRefundTarget._id}`, {
        status: editRefundStatus,
        reason: editRefundReason.trim(),
      });
      setEditRefundTarget(null);
      setEditRefundReason('');
      setEditRefundErr('');
      loadAll();
    } catch (err) {
      setEditRefundErr(err.response?.data?.error || 'Could not update refund status');
    } finally {
      setEditRefundSaving(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2, pb: 0 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ sm: 'center' }}
            spacing={1}
            mb={1.5}
          >
            <Typography variant="h6" fontWeight={800}>
              Subscriptions & Refunds
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Button
                size="small"
                variant="contained"
                onClick={openAddManualPayment}
              >
                + Record Payment / Assign Plan
              </Button>
              {activeTab === 0 &&
                ['all', 'active', 'trialing', 'expiring', 'expired', 'cancelled', 'suspended'].map((st) => (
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
                size="small"
                variant="outlined"
                onClick={() => {
                  if (activeTab === 0) {
                    exportToCsv(
                      'subscriptions.csv',
                      ['Business', 'Phone', 'Plan', 'Renewal Date', 'Updated', 'Status'],
                      subscriptions.map((s) => [
                        s.businessId?.name || '',
                        s.businessId?.phone || '',
                        s.planId?.name || 'Plan',
                        s.renewalDate ? new Date(s.renewalDate).toLocaleDateString('en-IN') : '',
                        formatDateTime(s.updatedAt || s.createdAt),
                        s.status,
                      ])
                    );
                  } else {
                    exportToCsv(
                      'subscription-refunds.csv',
                      ['Business', 'Phone', 'Plan', 'Amount (INR)', 'Notes', 'Date & Time', 'Status'],
                      refunds.map((r) => [
                        r.businessId?.name || '',
                        r.businessId?.phone || '',
                        r.planName || 'Plan',
                        ((r.amountPaise || 0) / 100).toFixed(2),
                        r.adminReason || r.notes || '',
                        formatDateTime(r.createdAt),
                        r.status,
                      ])
                    );
                  }
                }}
              >
                Export CSV
              </Button>
            </Stack>
          </Stack>
          <Tabs
            value={activeTab}
            onChange={(_, v) => setActiveTab(v)}
            sx={{ borderTop: '1px solid', borderColor: 'divider' }}
          >
            <Tab label={`Subscriptions (${total})`} />
            <Tab label={`Refunds & Requests (${refundTotal})`} />
          </Tabs>
        </CardContent>
      </Card>

      {activeTab === 0 ? (
        <Card>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Business</TableCell>
                  <TableCell>Plan</TableCell>
                  <TableCell>Renewal & Updated</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {subscriptions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 5 }}>
                      <Typography variant="body2" color="text.secondary" fontWeight={600}>
                        No data found
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  subscriptions.map((s) => (
                  <TableRow key={s._id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>
                        {s.businessId?.name || 'Business'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.businessId?.town} • {s.businessId?.phone}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                        <Chip size="small" label={s.planId?.name || 'Plan'} variant="outlined" />
                        <Chip
                          size="small"
                          label={s.status === 'trialing' || s.billingCycle === 'trial' ? 'FREE TRIAL' : (s.billingCycle || 'monthly').toUpperCase()}
                          color={s.status === 'trialing' || s.billingCycle === 'trial' ? 'info' : 'default'}
                          variant="filled"
                        />
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {s.renewalDate ? new Date(s.renewalDate).toLocaleDateString('en-IN') : '-'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Updated: {formatDateTime(s.updatedAt || s.createdAt)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <StatusPill status={s.status} />
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <Button
                          size="small"
                          variant="contained"
                          sx={{ borderRadius: 99 }}
                          onClick={() => openManageSub(s)}
                        >
                          Manage
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          sx={{ borderRadius: 99 }}
                          onClick={() => extend30Days(s._id)}
                        >
                          +30 Days
                        </Button>
                        {s.status !== 'cancelled' && s.status !== 'trialing' && s.billingCycle !== 'trial' && (s.amountPaise || 0) > 0 && (
                          <Button
                            size="small"
                            color="warning"
                            variant="outlined"
                            sx={{ borderRadius: 99 }}
                            onClick={() => {
                              const defPaise = s.amountPaise || 0;
                              setRefundAmountRupees(defPaise > 0 ? formatPaiseInput(defPaise) : '');
                              setRefundNotes('');
                              setRefundErr('');
                              setRefundConfirm(s);
                            }}
                          >
                            Refund
                          </Button>
                        )}
                        <StatusActionButtons
                          status={s.status === 'suspended' ? 'suspended' : 'active'}
                          onSuspend={() =>
                            setStatusConfirm({
                              s,
                              next: 'suspended',
                              title: `Suspend Subscription?`,
                              message: `Suspend subscription for "${s.businessId?.name}"?`,
                              confirmText: 'Suspend',
                              variant: 'warning',
                            })
                          }
                          onActivate={() =>
                            setStatusConfirm({
                              s,
                              next: 'active',
                              title: `Activate Subscription?`,
                              message: `Activate subscription for "${s.businessId?.name}"?`,
                              confirmText: 'Activate',
                              variant: 'success',
                            })
                          }
                        />
                      </Box>
                    </TableCell>
                  </TableRow>
                  ))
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
      ) : (
        <Card>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Business</TableCell>
                  <TableCell>Plan</TableCell>
                  <TableCell>Refund Amount</TableCell>
                  <TableCell>Notes</TableCell>
                  <TableCell>Date & Time</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {refunds.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                        No subscription refunds recorded yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  refunds.map((r) => (
                    <TableRow key={r._id} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {r.businessId?.name || 'Business'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {r.businessId?.town} • {r.businessId?.phone}
                        </Typography>
                      </TableCell>
                      <TableCell>{r.planName || 'Plan'}</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700} color="error.main">
                          {formatINR(r.amountPaise)}
                        </Typography>
                      </TableCell>
                      <TableCell>{r.adminReason || r.notes || '-'}</TableCell>
                      <TableCell>{formatDateTime(r.createdAt)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={(r.status || 'pending').toUpperCase()}
                          color={
                            r.status === 'refunded'
                              ? 'success'
                              : r.status === 'rejected'
                              ? 'error'
                              : r.status === 'processing'
                              ? 'info'
                              : 'warning'
                          }
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          {r.status === 'pending' && (
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              sx={{ borderRadius: 99 }}
                              onClick={() => setApproveRefundConfirm(r)}
                            >
                              Approve
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            sx={{ borderRadius: 99 }}
                            onClick={() => openEditRefund(r)}
                          >
                            Update Status
                          </Button>
                          <Button
                            size="small"
                            variant="text"
                            sx={{ borderRadius: 99 }}
                            onClick={() => setDetailRefund(r)}
                          >
                            Details
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <AdminPagination
            total={refundTotal}
            page={refundPage}
            rowsPerPage={refundRowsPerPage}
            onPageChange={(p) => setRefundPage(p)}
            onRowsPerPageChange={(val) => {
              setRefundRowsPerPage(val);
              setRefundPage(0);
            }}
          />
        </Card>
      )}

      <ConfirmDeleteDialog
        open={!!statusConfirm}
        title={statusConfirm?.title}
        message={statusConfirm?.message}
        confirmText={statusConfirm?.confirmText}
        variant={statusConfirm?.variant}
        onClose={() => setStatusConfirm(null)}
        onConfirm={async () => {
          await setSubStatus(statusConfirm.s, statusConfirm.next);
          setStatusConfirm(null);
        }}
      />

      <Dialog open={openManualModal} onClose={closeManualModal} maxWidth="sm" fullWidth>
        <form noValidate onSubmit={saveManualSub}>
          <DialogTitle fontWeight={800}>
            {manualSubId ? 'Manage Subscription / Record Payment' : 'Record Manual Payment / Assign Plan'}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {manualErr && <Alert severity="error">{manualErr}</Alert>}

              {manualSubId && (
                <Stack direction="row" spacing={1}>
                  <Chip
                    label="Record Payment & Activate"
                    clickable
                    color={manualMode === 'payment' ? 'primary' : 'default'}
                    variant={manualMode === 'payment' ? 'filled' : 'outlined'}
                    onClick={() => {
                      setManualErr('');
                      if (manualMode === 'update_only') {
                        prevUpdateStatusRef.current = manualForm.status;
                      }
                      setManualMode('payment');
                      setManualForm((p) => ({
                        ...p,
                        status: p.billingCycle === 'trial' || p.status === 'trialing' ? 'trialing' : 'active',
                      }));
                    }}
                  />
                  <Chip
                    label="Update Plan / Dates Only"
                    clickable
                    color={manualMode === 'update_only' ? 'primary' : 'default'}
                    variant={manualMode === 'update_only' ? 'filled' : 'outlined'}
                    onClick={() => {
                      setManualErr('');
                      setManualMode('update_only');
                      setManualForm((p) => ({
                        ...p,
                        status: prevUpdateStatusRef.current || p.status,
                      }));
                    }}
                  />
                </Stack>
              )}

              <TextField
                select
                required
                fullWidth
                size="small"
                label="Business"
                disabled={!!manualSubId}
                value={manualForm.businessId}
                onChange={(e) => setManualForm((p) => ({ ...p, businessId: e.target.value }))}
              >
                {manualBusinessOption &&
                  !businesses.some((b) => b._id === manualBusinessOption._id) && (
                    <MenuItem key={manualBusinessOption._id} value={manualBusinessOption._id}>
                      {manualBusinessOption.name} ({manualBusinessOption.phone || '-'})
                    </MenuItem>
                  )}
                {businesses.map((b) => (
                  <MenuItem key={b._id} value={b._id}>
                    {b.name} ({b.phone})
                  </MenuItem>
                ))}
              </TextField>

              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    required
                    fullWidth
                    size="small"
                    label="Plan"
                    value={manualForm.planId}
                    onChange={(e) => {
                      const pObj = plans.find((x) => x._id === e.target.value);
                      const free = isFreePlan(pObj);
                      const nextCycle = free ? 'trial' : manualForm.billingCycle;
                      const amtPaise =
                        nextCycle === 'annual'
                          ? pObj?.annualPricePaise || 0
                          : nextCycle === 'trial'
                            ? 0
                            : pObj?.monthlyPricePaise || 0;
                      setManualErr('');
                      setManualForm((p) => ({
                        ...p,
                        planId: e.target.value,
                        billingCycle: nextCycle,
                        ...(free && manualMode === 'payment' ? { status: 'trialing' } : {}),
                        renewalDate: p.startDate
                          ? computeEndDate(p.startDate, nextCycle, pObj?.trialDays || 14)
                          : p.renewalDate,
                        amountRupees: formatPaiseInput(amtPaise),
                      }));
                    }}
                  >
                    {plans.map((pl) => (
                      <MenuItem key={pl._id} value={pl._id}>
                        {pl.name} ({formatINR(pl.monthlyPricePaise)}/mo)
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Billing Cycle"
                    value={manualForm.billingCycle}
                    onChange={(e) => {
                      const cyc = e.target.value;
                      if (cyc === manualForm.billingCycle) return;
                      const pObj = plans.find((x) => x._id === manualForm.planId);
                      const amtPaise =
                        cyc === 'annual'
                          ? pObj?.annualPricePaise || 0
                          : cyc === 'trial'
                            ? 0
                            : pObj?.monthlyPricePaise || 0;
                      setManualErr('');
                      setManualForm((p) => ({
                        ...p,
                        billingCycle: cyc,
                        ...(manualMode === 'payment'
                          ? { status: cyc === 'trial' ? 'trialing' : 'active' }
                          : {}),
                        renewalDate: p.startDate
                          ? computeEndDate(p.startDate, cyc, pObj?.trialDays || 14)
                          : p.renewalDate,
                        amountRupees: formatPaiseInput(amtPaise),
                      }));
                    }}
                  >
                    <MenuItem value="monthly">Monthly</MenuItem>
                    <MenuItem value="annual">Annual</MenuItem>
                    <MenuItem value="trial">Free Trial</MenuItem>
                  </TextField>
                </Grid>
              </Grid>

              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    required
                    fullWidth
                    size="small"
                    type="date"
                    label="Start Date"
                    InputLabelProps={{ shrink: true }}
                    value={manualForm.startDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      const pObj = plans.find((x) => x._id === manualForm.planId);
                      setManualErr('');
                      setManualForm((p) => ({
                        ...p,
                        startDate: nextStart,
                        renewalDate: nextStart
                          ? computeEndDate(nextStart, p.billingCycle, pObj?.trialDays || 14)
                          : p.renewalDate,
                      }));
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    required
                    fullWidth
                    size="small"
                    type="date"
                    label="Renewal / End Date"
                    InputLabelProps={{ shrink: true }}
                    value={manualForm.renewalDate}
                    onChange={(e) => {
                      setManualErr('');
                      setManualForm((p) => ({ ...p, renewalDate: e.target.value }));
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Status"
                    value={
                      manualMode === 'payment'
                        ? manualForm.status === 'trialing'
                          ? 'trialing'
                          : 'active'
                        : manualForm.status
                    }
                    helperText={
                      manualMode === 'payment' && manualSubId
                        ? 'Use "Update Plan / Dates Only" for other statuses.'
                        : undefined
                    }
                    onChange={(e) => {
                      const nextStatus = e.target.value;
                      if (manualMode === 'update_only') {
                        prevUpdateStatusRef.current = nextStatus;
                      }
                      setManualForm((p) => ({ ...p, status: nextStatus }));
                    }}
                  >
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="trialing">Trialing</MenuItem>
                    {manualMode === 'update_only' && (
                      <MenuItem value="expiring">Expiring</MenuItem>
                    )}
                    {manualMode === 'update_only' && (
                      <MenuItem value="expired">Expired</MenuItem>
                    )}
                    {manualMode === 'update_only' && (
                      <MenuItem value="suspended">Suspended</MenuItem>
                    )}
                    {manualMode === 'update_only' && (
                      <MenuItem value="cancelled">Cancelled</MenuItem>
                    )}
                  </TextField>
                </Grid>
              </Grid>

              {manualMode === 'update_only' && (
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  inputProps={{ min: '0', step: '0.01' }}
                  label="Subscription Amount (₹)"
                  value={manualForm.amountRupees}
                  onChange={(e) => {
                    setManualErr('');
                    setManualForm((p) => ({ ...p, amountRupees: e.target.value }));
                  }}
                />
              )}

              {manualMode === 'payment' && (
                <>
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        required
                        fullWidth
                        size="small"
                        type="number"
                        inputProps={{ min: manualForm.billingCycle === 'trial' ? '0' : '0.01', step: '0.01' }}
                        label="Amount Received (₹)"
                        value={manualForm.amountRupees}
                        onChange={(e) => {
                          setManualErr('');
                          setManualForm((p) => ({ ...p, amountRupees: e.target.value }));
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        label="Payment Method"
                        value={manualForm.method}
                        onChange={(e) => setManualForm((p) => ({ ...p, method: e.target.value }))}
                      >
                        <MenuItem value="upi">GPay / UPI</MenuItem>
                        <MenuItem value="cash">Cash</MenuItem>
                        <MenuItem value="bank_transfer">Bank Transfer</MenuItem>
                        <MenuItem value="card">Card</MenuItem>
                        <MenuItem value="other">Other</MenuItem>
                      </TextField>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="date"
                        label="Paid Date"
                        InputLabelProps={{ shrink: true }}
                        value={manualForm.paidDate}
                        onChange={(e) => setManualForm((p) => ({ ...p, paidDate: e.target.value }))}
                      />
                    </Grid>
                  </Grid>
                  <TextField
                    fullWidth
                    size="small"
                    label="GPay / UTR / Reference # (Optional)"
                    placeholder="e.g. 436123456789"
                    value={manualForm.referenceNumber}
                    onChange={(e) => setManualForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    multiline
                    rows={2}
                    label="Notes (Optional)"
                    placeholder="e.g. Paid via GPay to owner number"
                    value={manualForm.notes}
                    onChange={(e) => setManualForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeManualModal} disabled={manualSaving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={manualSaving}>
              {manualSaving
                ? 'Saving...'
                : manualMode === 'update_only'
                  ? 'Save Plan & Dates'
                  : 'Record Payment & Activate'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={!!refundConfirm} onClose={closeRefundModal} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>Issue Subscription Refund</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {refundErr && <Alert severity="error">{refundErr}</Alert>}
            <Typography variant="body2" color="text.secondary">
              Business: <strong>{refundConfirm?.businessId?.name}</strong> • Plan: <strong>{refundConfirm?.planId?.name}</strong>
              <br />
              Issuing a refund will cancel their subscription and notify the owner.
            </Typography>
            <TextField
              required
              fullWidth
              size="small"
              type="number"
              inputProps={{ min: '0.01', step: '0.01' }}
              label="Refund Amount (₹) — edit for partial refund"
              value={refundAmountRupees}
              onChange={(e) => {
                setRefundErr('');
                setRefundAmountRupees(e.target.value);
              }}
            />
            <TextField
              fullWidth
              size="small"
              multiline
              rows={2}
              label="Reason / Notes"
              placeholder="e.g. Partial refund via GPay"
              value={refundNotes}
              onChange={(e) => setRefundNotes(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={closeRefundModal} disabled={refundSaving}>Cancel</Button>
          <Button
            color="warning"
            variant="contained"
            disabled={refundSaving}
            onClick={() => issueRefund(refundConfirm)}
          >
            {refundSaving ? 'Issuing...' : 'Issue Refund'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!approveRefundConfirm}
        title="Approve & Process Refund?"
        message={`Approve refund of ${formatINR(approveRefundConfirm?.amountPaise || 0)} for "${approveRefundConfirm?.businessId?.name}" and send push notification to the owner?`}
        confirmText="Approve & Notify"
        variant="success"
        onClose={() => setApproveRefundConfirm(null)}
        onConfirm={async () => {
          await approveRefund(approveRefundConfirm);
          setApproveRefundConfirm(null);
        }}
      />

      <Dialog open={!!editRefundTarget} onClose={closeEditRefundModal} maxWidth="xs" fullWidth>
        <DialogTitle>Update Refund Status</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {editRefundErr && <Alert severity="error">{editRefundErr}</Alert>}
            <Typography variant="body2" color="text.secondary">
              {editRefundTarget?.businessId?.name} • {formatINR(editRefundTarget?.amountPaise)}
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              label="Refund Status"
              value={editRefundStatus}
              onChange={(e) => setEditRefundStatus(e.target.value)}
            >
              <MenuItem value="pending">Pending</MenuItem>
              <MenuItem value="processing">Processing</MenuItem>
              <MenuItem value="refunded">Refunded</MenuItem>
              <MenuItem value="rejected">Rejected</MenuItem>
            </TextField>
            <TextField
              fullWidth
              multiline
              rows={3}
              size="small"
              label="Reason / Admin Note"
              placeholder="Visible to the business owner in their app"
              value={editRefundReason}
              onChange={(e) => setEditRefundReason(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeEditRefundModal} disabled={editRefundSaving}>Cancel</Button>
          <Button variant="contained" disabled={editRefundSaving} onClick={saveRefundUpdate}>
            {editRefundSaving ? 'Saving...' : 'Save & Notify Owner'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!detailRefund} onClose={() => setDetailRefund(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Refund Details & Timeline</DialogTitle>
        <DialogContent dividers>
          {detailRefund && (
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {detailRefund.businessId?.name || 'Business'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {detailRefund.planName || 'Plan'} • {formatINR(detailRefund.amountPaise)}
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  label={(detailRefund.status || 'pending').toUpperCase()}
                  color={
                    detailRefund.status === 'refunded'
                      ? 'success'
                      : detailRefund.status === 'rejected'
                      ? 'error'
                      : detailRefund.status === 'processing'
                      ? 'info'
                      : 'warning'
                  }
                />
              </Stack>

              <Typography variant="subtitle2" fontWeight={700}>
                Status & Reason History ({(detailRefund.refundHistory || []).length})
              </Typography>
              {(detailRefund.refundHistory || []).length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {detailRefund.adminReason || detailRefund.notes || 'No status updates recorded yet.'}
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {[...(detailRefund.refundHistory || [])].reverse().map((h, i) => (
                    <Box
                      key={i}
                      sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="caption" fontWeight={800}>
                          {(h.status || '').toUpperCase()}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatDateTime(h.updatedAt)}
                        </Typography>
                      </Stack>
                      {!!h.reason && (
                        <Typography variant="body2" sx={{ mt: 0.5 }}>
                          {h.reason}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.secondary">
                        Updated by: {h.updatedByName || 'Super Admin'}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailRefund(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
