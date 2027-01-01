import { useCallback, useEffect, useState } from 'react';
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
  Grid,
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
  Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, Download as DownloadIcon, Edit as EditIcon } from '@mui/icons-material';
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { StatusPill } from '../components/StatusControls.jsx';

const formatINR = (paise = 0) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    (Number(paise) || 0) / 100
  );

const toLocalYmd = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatPaiseInput = (paise) => {
  const n = Number(paise || 0);
  if (!Number.isFinite(n)) return '';
  return (n / 100).toFixed(2).replace(/\.00$/, '');
};

const formatDate = (value) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

export function SubscriptionReportsPage() {
  const [period, setPeriod] = useState('month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState('all');
  const [tab, setTab] = useState(0);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reportError, setReportError] = useState('');
  const [expOpen, setExpOpen] = useState(false);
  const [expSaving, setExpSaving] = useState(false);
  const [expError, setExpError] = useState('');
  const [expDeleteTarget, setExpDeleteTarget] = useState(null);
  const [expDeleting, setExpDeleting] = useState(false);
  const [expForm, setExpForm] = useState({
    _id: null,
    category: 'server_hosting',
    title: '',
    amountRupees: '',
    expenseDate: toLocalYmd(),
    dueDate: toLocalYmd(),
    status: 'paid',
    recurringCycle: 'one_time',
    notes: '',
  });

  const closeExpModal = () => {
    if (expSaving) return;
    setExpOpen(false);
    setExpError('');
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    setReportError('');
    try {
      const params = { period, status };
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      const res = await adminApi.get('/admin/reports/subscriptions', { params });
      setReport(res.data);
    } catch (err) {
      setReportError(err.response?.data?.error || err.message || 'Could not load subscription report.');
    } finally {
      setLoading(false);
    }
  }, [period, fromDate, toDate, status]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const summary = report?.summary || {};
  const planBreakdown = report?.planBreakdown || [];
  const periodBreakdown = report?.periodBreakdown || [];
  const platformExpenses = report?.platformExpenses || [];
  const otpUsage = report?.otpUsage || {};

  const EXP_CAT_LABELS = {
    server_hosting: 'Render / Server Hosting',
    database: 'MongoDB / Database',
    whatsapp_otp: 'WhatsApp OTP',
    sms_otp: 'SMS OTP',
    payment_gateway: 'Razorpay / Gateway Fee',
    domain_playstore: 'Domain / Play Store',
    marketing: 'Marketing / Ads',
    other: 'Other',
  };

  const handleSaveExpense = async () => {
    if (expSaving) return;
    setExpError('');
    const title = expForm.title.trim();
    const rawAmt = String(expForm.amountRupees ?? '').trim();
    const amt = rawAmt === '' ? NaN : Number(rawAmt);
    if (title.length < 2) {
      setExpError('Enter a valid title (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setExpError('Enter an amount greater than ₹0.');
      return;
    }
    if (expForm.status === 'pending' && !expForm.dueDate) {
      setExpError('Please select a due date for pending bills.');
      return;
    }
    if (expForm.status !== 'pending' && !expForm.expenseDate) {
      setExpError('Please select a paid date.');
      return;
    }
    setExpSaving(true);
    try {
      const payload = {
        category: expForm.category,
        title,
        amountPaise: Math.round(amt * 100),
        expenseDate: expForm.expenseDate ? new Date(`${expForm.expenseDate}T12:00:00`).toISOString() : new Date().toISOString(),
        dueDate: expForm.dueDate ? new Date(`${expForm.dueDate}T12:00:00`).toISOString() : null,
        status: expForm.status || 'paid',
        recurringCycle: expForm.recurringCycle || 'one_time',
        notes: expForm.notes.trim(),
      };
      if (expForm._id) {
        await adminApi.patch(`/admin/platform-expenses/${expForm._id}`, payload);
      } else {
        await adminApi.post('/admin/platform-expenses', payload);
      }
      setExpOpen(false);
      setExpError('');
      await loadReport();
    } catch (err) {
      setExpError(err.response?.data?.error || 'Could not save platform cost.');
    } finally {
      setExpSaving(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!expDeleteTarget || expDeleting) return;
    setExpDeleting(true);
    try {
      await adminApi.delete(`/admin/platform-expenses/${expDeleteTarget._id}`);
      setExpDeleteTarget(null);
      await loadReport();
    } catch (err) {
      setReportError(err.response?.data?.error || 'Could not delete platform cost.');
    } finally {
      setExpDeleting(false);
    }
  };

  const handleMarkBillPaid = async (id) => {
    try {
      await adminApi.post(`/admin/platform-expenses/${id}/mark-paid`);
      await loadReport();
    } catch (err) {
      setReportError(err.response?.data?.error || 'Could not mark bill as paid.');
    }
  };
  const payments = report?.payments || [];
  const subscriptions = report?.subscriptions || [];

  const handleExport = () => {
    exportToCsv(
      `subscription-report-${fromDate || period}.csv`,
      ['Date', 'Business', 'Phone', 'Plan', 'Type', 'Status', 'Amount (INR)', 'Method', 'Notes'],
      payments.map((p) => [
        formatDateTime(p.createdAt),
        p.businessId?.name || '-',
        p.businessId?.phone || '-',
        p.planName || '-',
        p.transactionType,
        p.status,
        ((p.amountPaise || 0) / 100).toFixed(2),
        p.method || '-',
        p.adminReason || p.notes || '',
      ])
    );
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={800}>
            Subscription Reports
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Track subscription revenue, refunds, plan performance, and renewals by date range
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleExport} disabled={payments.length === 0}>
          Export Transactions CSV
        </Button>
      </Stack>

      {reportError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          onClose={() => setReportError('')}
          action={
            <Button color="inherit" size="small" onClick={loadReport}>
              Retry
            </Button>
          }
        >
          {reportError}
        </Alert>
      )}

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} flexWrap="wrap">
            <Stack direction="row" spacing={1} flexWrap="wrap">
              {[
                { key: 'today', label: 'Today' },
                { key: 'week', label: 'Week' },
                { key: 'month', label: 'Month' },
                { key: 'year', label: 'This Year' },
                { key: 'all', label: 'All Time' },
              ].map((opt) => {
                const active = period === opt.key && !fromDate && !toDate;
                return (
                  <Button
                    key={opt.key}
                    size="small"
                    variant={active ? 'contained' : 'outlined'}
                    onClick={() => {
                      setPeriod(opt.key);
                      setFromDate('');
                      setToDate('');
                    }}
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </Stack>

            <TextField
              label="From Date"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: toDate || undefined }}
              value={fromDate}
              onChange={(e) => {
                const v = e.target.value;
                setFromDate(v);
                if (toDate && v && v > toDate) setToDate(v);
              }}
            />
            <TextField
              label="To Date"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: fromDate || undefined }}
              value={toDate}
              onChange={(e) => {
                const v = e.target.value;
                if (fromDate && v && v < fromDate) return;
                setToDate(v);
              }}
            />
            <TextField
              select
              label="Sub Status"
              size="small"
              sx={{ minWidth: 150 }}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {[
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active' },
                { value: 'trialing', label: 'Trialing' },
                { value: 'expired', label: 'Expired' },
                { value: 'expiring', label: 'Expiring' },
                { value: 'cancelled', label: 'Cancelled' },
                { value: 'suspended', label: 'Suspended' },
              ].map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>
            {(fromDate || toDate || status !== 'all') && (
              <Button
                size="small"
                color="error"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setStatus('all');
                }}
              >
                Clear Filters
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2} mb={2}>
        {[
          { label: 'Gross Collected', value: formatINR(summary.grossCollectedPaise), sub: `${summary.paymentsCount || 0} payment(s)`, color: 'primary.main' },
          { label: 'Refunded', value: formatINR(summary.refundedPaise), sub: `${summary.refundsCount || 0} refund(s) • Pending: ${formatINR(summary.pendingRefundsPaise)}`, color: 'error.main' },
          { label: 'Net Subscription Revenue', value: formatINR(summary.netRevenuePaise), sub: 'Collected minus refunds', color: 'success.main' },
          { label: 'New Subscriptions', value: summary.newSubscriptionsCount ?? 0, sub: `Active: ${summary.activeCount ?? 0} • Trial: ${summary.trialingCount ?? 0} • Exp/Can: ${(summary.expiredCount ?? 0) + (summary.cancelledCount ?? 0)}`, color: 'secondary.main' },
        ].map((kpi) => (
          <Grid item xs={12} sm={6} md={3} key={kpi.label}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {kpi.label}
                </Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: kpi.color, my: 0.5 }}>
                  {kpi.value}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {kpi.sub}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2} mb={3}>
        {[
          {
            label: 'Server & Platform Costs',
            value: formatINR(summary.platformExpensesPaise),
            sub: `${platformExpenses.filter((e) => e.status !== 'pending').length} paid • Due: ${formatINR(summary.pendingPlatformBillsPaise)}`,
            color: 'warning.main',
          },
          { label: 'WhatsApp / SMS OTP Cost', value: formatINR(summary.totalOtpCostPaise), sub: `WA: ${otpUsage.whatsappCount || 0} • SMS: ${otpUsage.smsCount || 0}`, color: 'info.main' },
          { label: 'Razorpay Fees (Est.)', value: formatINR(summary.gatewayFeesPaise), sub: '2.36% on live payments', color: 'text.secondary' },
          {
            label: `Your SaaS Net Profit (${summary.profitMarginPercent ?? 0}%)`,
            value: formatINR(summary.saasNetProfitPaise),
            sub: 'Net Revenue − Server − OTP − Gateway',
            color: (summary.saasNetProfitPaise ?? 0) >= 0 ? 'success.main' : 'error.main',
          },
        ].map((kpi) => (
          <Grid item xs={12} sm={6} md={3} key={kpi.label}>
            <Card sx={{ borderLeft: 4, borderColor: kpi.color }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {kpi.label}
                </Typography>
                <Typography variant="h5" fontWeight={800} sx={{ color: kpi.color, my: 0.5 }}>
                  {kpi.value}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {kpi.sub}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }} variant="scrollable" scrollButtons="auto">
          <Tab label={`Plan Breakdown (${planBreakdown.length})`} />
          <Tab label={`Period Breakdown (${periodBreakdown.length})`} />
          <Tab label={`Transactions (${payments.length})`} />
          <Tab label={`Subscriptions in Range (${subscriptions.length})`} />
          <Tab label={`Server & Platform Costs (${platformExpenses.length})`} />
        </Tabs>

        <CardContent>
          {loading ? (
            <Typography color="text.secondary">Loading report...</Typography>
          ) : tab === 0 ? (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Plan</TableCell>
                    <TableCell align="right">Total Subs</TableCell>
                    <TableCell align="right">Active/Trial</TableCell>
                    <TableCell align="right">Collected</TableCell>
                    <TableCell align="right">Refunded</TableCell>
                    <TableCell align="right">Net Revenue</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {planBreakdown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center">No plan data in selected range</TableCell>
                    </TableRow>
                  ) : (
                    planBreakdown.map((r) => (
                      <TableRow key={r.planName}>
                        <TableCell><strong>{r.planName}</strong></TableCell>
                        <TableCell align="right">{r.subscriptionsCount}</TableCell>
                        <TableCell align="right">{r.activeCount}</TableCell>
                        <TableCell align="right">{formatINR(r.collectedPaise)}</TableCell>
                        <TableCell align="right" sx={{ color: 'error.main' }}>{formatINR(r.refundedPaise)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: 'success.main' }}>{formatINR(r.netPaise)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          ) : tab === 1 ? (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Period</TableCell>
                    <TableCell align="right">Payments</TableCell>
                    <TableCell align="right">Collected</TableCell>
                    <TableCell align="right">Refunded</TableCell>
                    <TableCell align="right">Net Revenue</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {periodBreakdown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} align="center">No transactions in selected range</TableCell>
                    </TableRow>
                  ) : (
                    periodBreakdown.map((r) => (
                      <TableRow key={r.key}>
                        <TableCell><strong>{r.label}</strong></TableCell>
                        <TableCell align="right">{r.paymentsCount}</TableCell>
                        <TableCell align="right">{formatINR(r.collectedPaise)}</TableCell>
                        <TableCell align="right" sx={{ color: 'error.main' }}>{formatINR(r.refundedPaise)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: 'success.main' }}>{formatINR(r.netPaise)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          ) : tab === 2 ? (
            <Box>
              {(() => {
                const attentionPayments = payments.filter((p) => ['failed', 'created'].includes(p.status));
                if (attentionPayments.length === 0) return null;
                return (
                  <Alert severity="warning" sx={{ mb: 2 }}>
                    <strong>{attentionPayments.length} Failed / Incomplete Checkout(s):</strong>{' '}
                    {attentionPayments
                      .slice(0, 5)
                      .map((p) => `${p.businessId?.name || 'Business'} (${p.businessId?.phone || '-'} • ${formatINR(p.amountPaise)} • ${p.status})`)
                      .join(', ')}
                    {attentionPayments.length > 5 ? ` +${attentionPayments.length - 5} more` : ''}
                  </Alert>
                );
              })()}
              <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Business</TableCell>
                    <TableCell>Plan</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell>Notes / Reason</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {payments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center">No transactions in selected range</TableCell>
                    </TableRow>
                  ) : (
                    payments.map((p) => (
                      <TableRow key={p._id}>
                        <TableCell>{formatDateTime(p.createdAt)}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{p.businessId?.name || '-'}</Typography>
                          <Typography variant="caption" color="text.secondary">{p.businessId?.phone || ''}</Typography>
                        </TableCell>
                        <TableCell>{p.planName || '-'}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={p.transactionType === 'refund' ? 'Refund' : 'Payment'}
                            color={p.transactionType === 'refund' ? 'warning' : 'primary'}
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell><StatusPill status={p.status} /></TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: p.transactionType === 'refund' ? 'error.main' : 'success.main' }}>
                          {p.transactionType === 'refund' ? '-' : ''}{formatINR(p.amountPaise)}
                        </TableCell>
                        <TableCell>{p.adminReason || p.notes || '-'}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            </Box>
          ) : tab === 3 ? (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Business</TableCell>
                    <TableCell>Plan</TableCell>
                    <TableCell>Cycle</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Start Date</TableCell>
                    <TableCell>Renewal / Expiry</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {subscriptions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center">No subscriptions started in selected range</TableCell>
                    </TableRow>
                  ) : (
                    subscriptions.map((s) => (
                      <TableRow key={s._id}>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{s.businessId?.name || '-'}</Typography>
                          <Typography variant="caption" color="text.secondary">{s.businessId?.phone || ''}</Typography>
                        </TableCell>
                        <TableCell>{s.planId?.name || '-'}</TableCell>
                        <TableCell sx={{ textTransform: 'capitalize' }}>{s.billingCycle || 'monthly'}</TableCell>
                        <TableCell><StatusPill status={s.status} /></TableCell>
                        <TableCell>{formatDate(s.startDate || s.createdAt)}</TableCell>
                        <TableCell>{formatDate(s.renewalDate || s.trialEndsAt)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={2}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={800}>
                    Server, Render, Database & Platform Costs
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    WhatsApp OTPs: {otpUsage.whatsappCount || 0} ({formatINR(otpUsage.whatsappCostPaise)}) • SMS OTPs: {otpUsage.smsCount || 0} ({formatINR(otpUsage.smsCostPaise)})
                  </Typography>
                </Box>
                <Button
                  variant="contained"
                  startIcon={<AddIcon />}
                  onClick={() => {
                    const today = toLocalYmd();
                    setExpError('');
                    setExpForm({
                      _id: null,
                      category: 'server_hosting',
                      title: '',
                      amountRupees: '',
                      expenseDate: today,
                      dueDate: today,
                      status: 'pending',
                      recurringCycle: 'monthly',
                      notes: '',
                    });
                    setExpOpen(true);
                  }}
                >
                  Add Server / Platform Cost
                </Button>
              </Stack>

              {(summary.pendingBillsCount || 0) > 0 && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  <strong>{summary.pendingBillsCount} Pending Bill(s) Due: {formatINR(summary.pendingPlatformBillsPaise)}</strong> — You will also get automatic reminders in the Super Admin Bell 3 days before & on the due date.
                </Alert>
              )}

              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Date / Due</TableCell>
                      <TableCell>Category</TableCell>
                      <TableCell>Title</TableCell>
                      <TableCell>Status / Cycle</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {platformExpenses.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} align="center">No server/platform expenses logged in this period</TableCell>
                      </TableRow>
                    ) : (
                      platformExpenses.map((ex) => {
                        const isPending = ex.status === 'pending';
                        return (
                        <TableRow key={ex._id} sx={isPending ? { bgcolor: 'rgba(245, 158, 11, 0.08)' } : undefined}>
                          <TableCell>
                            <Typography variant="body2" fontWeight={700}>
                              {isPending && ex.dueDate ? `Due: ${formatDate(ex.dueDate)}` : formatDate(ex.expenseDate)}
                            </Typography>
                            {ex.notes ? <Typography variant="caption" color="text.secondary">{ex.notes}</Typography> : null}
                          </TableCell>
                          <TableCell>
                            <Chip size="small" label={EXP_CAT_LABELS[ex.category] || ex.category} />
                          </TableCell>
                          <TableCell><Typography variant="body2" fontWeight={700}>{ex.title}</Typography></TableCell>
                          <TableCell>
                            <Stack direction="row" spacing={0.5} alignItems="center">
                              <Chip
                                size="small"
                                color={isPending ? 'warning' : 'success'}
                                label={isPending ? 'PENDING DUE' : 'PAID'}
                              />
                              {ex.recurringCycle && ex.recurringCycle !== 'one_time' && (
                                <Chip size="small" variant="outlined" label={ex.recurringCycle.toUpperCase()} />
                              )}
                            </Stack>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" fontWeight={800} color={isPending ? 'warning.main' : 'error.main'}>
                              {formatINR(ex.amountPaise)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            {isPending && (
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                sx={{ mr: 0.5, py: 0.25, px: 1, fontSize: 11 }}
                                onClick={() => handleMarkBillPaid(ex._id)}
                              >
                                Mark Paid
                              </Button>
                            )}
                            <IconButton
                              size="small"
                              onClick={() => {
                                setExpError('');
                                setExpForm({
                                  _id: ex._id,
                                  category: ex.category || 'server_hosting',
                                  title: ex.title || '',
                                  amountRupees: formatPaiseInput(ex.amountPaise),
                                  expenseDate: ex.expenseDate ? toLocalYmd(ex.expenseDate) : '',
                                  dueDate: ex.dueDate ? toLocalYmd(ex.dueDate) : '',
                                  status: ex.status || 'paid',
                                  recurringCycle: ex.recurringCycle || 'one_time',
                                  notes: ex.notes || '',
                                });
                                setExpOpen(true);
                              }}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                            <IconButton size="small" color="error" onClick={() => setExpDeleteTarget(ex)}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </CardContent>
      </Card>

      <Dialog open={expOpen} onClose={closeExpModal} maxWidth="xs" fullWidth>
        <DialogTitle>{expForm._id ? 'Edit Platform Cost' : 'Add Server / Platform Cost'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {expError && <Alert severity="error">{expError}</Alert>}
            <TextField
              select
              label="Category"
              size="small"
              value={expForm.category}
              onChange={(e) => setExpForm((p) => ({ ...p, category: e.target.value }))}
            >
              {Object.entries(EXP_CAT_LABELS).map(([k, lbl]) => (
                <MenuItem key={k} value={k}>{lbl}</MenuItem>
              ))}
            </TextField>
            <TextField
              label="Title *"
              size="small"
              placeholder="e.g. Render Starter Plan / MongoDB Atlas"
              value={expForm.title}
              onChange={(e) => {
                setExpError('');
                setExpForm((p) => ({ ...p, title: e.target.value }));
              }}
            />
            <TextField
              label="Amount (₹) *"
              size="small"
              type="number"
              inputProps={{ min: '0.01', step: '0.01' }}
              value={expForm.amountRupees}
              onChange={(e) => {
                setExpError('');
                setExpForm((p) => ({ ...p, amountRupees: e.target.value }));
              }}
            />
            <TextField
              select
              label="Status"
              size="small"
              value={expForm.status}
              onChange={(e) => {
                const nextStatus = e.target.value;
                setExpError('');
                setExpForm((p) => ({
                  ...p,
                  status: nextStatus,
                  dueDate: nextStatus === 'pending' && !p.dueDate ? p.expenseDate || toLocalYmd() : p.dueDate,
                  expenseDate: nextStatus === 'paid' && !p.expenseDate ? p.dueDate || toLocalYmd() : p.expenseDate,
                }));
              }}
            >
              <MenuItem value="pending">Pending Bill (Set Reminder)</MenuItem>
              <MenuItem value="paid">Already Paid</MenuItem>
            </TextField>
            <TextField
              select
              label="Recurring Cycle"
              size="small"
              value={expForm.recurringCycle}
              onChange={(e) => setExpForm((p) => ({ ...p, recurringCycle: e.target.value }))}
            >
              <MenuItem value="one_time">One-Time</MenuItem>
              <MenuItem value="monthly">Monthly (Auto-renews reminder)</MenuItem>
              <MenuItem value="yearly">Yearly (Auto-renews reminder)</MenuItem>
            </TextField>
            <TextField
              label={expForm.status === 'pending' ? 'Due Date *' : 'Paid Date *'}
              size="small"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={expForm.status === 'pending' ? expForm.dueDate : expForm.expenseDate}
              onChange={(e) => {
                setExpError('');
                setExpForm((p) =>
                  p.status === 'pending'
                    ? { ...p, dueDate: e.target.value, expenseDate: e.target.value }
                    : { ...p, expenseDate: e.target.value }
                );
              }}
            />
            <TextField
              label="Notes (optional)"
              size="small"
              value={expForm.notes}
              onChange={(e) => setExpForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeExpModal} disabled={expSaving}>Cancel</Button>
          <Button variant="contained" disabled={expSaving} onClick={handleSaveExpense}>
            {expSaving ? 'Saving...' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!expDeleteTarget}
        title="Delete Platform Cost"
        message={`Delete "${expDeleteTarget?.title}" (${formatINR(expDeleteTarget?.amountPaise)})?`}
        loading={expDeleting}
        onClose={() => setExpDeleteTarget(null)}
        onConfirm={handleDeleteExpense}
      />
    </Box>
  );
}

