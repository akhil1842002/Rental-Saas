import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Build as EquipIcon,
  Business as BizIcon,
  CheckCircle as ActiveIcon,
  CurrencyRupee as MrrIcon,
  EventAvailable as BookingsIcon,
  HourglassEmpty as PendingIcon,
  PauseCircleOutline as SuspendedIcon,
  SupportAgent as SupportIcon,
  TrendingUp as GmvIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../api/client.js';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { StatusActionButtons, StatusPill } from '../components/StatusControls.jsx';

const formatINR = (paise = 0) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    (Number(paise) || 0) / 100
  );

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('today');
  const periodLabel =
    { today: 'Today', week: 'Week', month: 'Month', year: 'This Year', all: 'All Time' }[period] || 'Today';
  const [chartMetric, setChartMetric] = useState('bookings'); // 'bookings' | 'revenue'
  const [statusConfirm, setStatusConfirm] = useState(null);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const load = (silent = false) => {
    adminApi
      .get('/admin/dashboard', { params: { period }, ...(silent ? { silent: true } : {}) })
      .then((res) => {
        setError('');
        setData(res.data);
      })
      .catch((err) => {
        if (!silent) {
          setError(err.response?.data?.error || err.message || 'Could not load dashboard');
        }
      });
  };

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 15000);
    const onFocus = () => load(true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [period]);

  const handleQuickStatus = async (id, status) => {
    setActionLoading(true);
    try {
      await adminApi.post(`/admin/businesses/${id}/status`, { status });
      setError('');
      load(false);
      return true;
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not update business status');
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const handleQuickExtend = async (subId) => {
    setActionLoading(true);
    try {
      await adminApi.patch(`/admin/subscriptions/${subId}`, { extendDays: 30, status: 'active' });
      setError('');
      load(false);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not extend subscription');
    } finally {
      setActionLoading(false);
    }
  };

  if (!data && error) {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => { setError(''); load(false); }}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  }

  if (!data) return <LinearProgress />;

  const {
    stats,
    charts,
    recentBusinesses = [],
    topBusinesses = [],
    expiringSoon = [],
    recentTickets = [],
    recentAudits = [],
    recentRefunds = [],
  } = data;

  const dailyTrend = charts?.dailyTrend || [];
  const maxVal = Math.max(
    1,
    ...dailyTrend.map((d) => (chartMetric === 'bookings' ? d.bookings : d.revenueRupees))
  );
  const totalCatCount = Math.max(
    1,
    (charts?.categoryDistribution || []).reduce((acc, c) => acc + c.count, 0)
  );

  const cards = [
    {
      label: 'Total Businesses',
      value: stats.totalBusinesses,
      icon: <BizIcon />,
      color: '#4F46E5',
      bg: '#EEF2FF',
      accent: 'linear-gradient(90deg, #4F46E5, #818CF8)',
    },
    {
      label: 'Active Businesses',
      value: stats.activeBusinesses,
      icon: <ActiveIcon />,
      color: '#16A34A',
      bg: '#DCFCE7',
      accent: 'linear-gradient(90deg, #16A34A, #4ADE80)',
    },
    {
      label: 'Pending Approval',
      value: stats.pendingBusinesses,
      icon: <PendingIcon />,
      color: '#D97706',
      bg: '#FEF3C7',
      accent: 'linear-gradient(90deg, #D97706, #FBBF24)',
    },
    {
      label: 'Suspended',
      value: stats.suspendedBusinesses,
      icon: <SuspendedIcon />,
      color: '#DC2626',
      bg: '#FEE2E2',
      accent: 'linear-gradient(90deg, #DC2626, #F87171)',
    },
    {
      label: 'SaaS MRR',
      value: formatINR(stats.mrrPaise),
      icon: <MrrIcon />,
      color: '#0D9488',
      bg: '#F0FDFA',
      accent: 'linear-gradient(90deg, #0D9488, #2DD4BF)',
    },
    {
      label: `Sub Collected (${periodLabel})`,
      value: formatINR(stats.subPaymentsTotalPaise),
      icon: <MrrIcon />,
      color: '#059669',
      bg: '#ECFDF5',
      accent: 'linear-gradient(90deg, #059669, #34D399)',
    },
    {
      label: `Refunded (${periodLabel})`,
      value: formatINR(stats.refundsTotalPaise),
      icon: <SuspendedIcon />,
      color: '#E11D48',
      bg: '#FFE4E6',
      accent: 'linear-gradient(90deg, #E11D48, #FB7185)',
    },
    {
      label: `Net Sub Revenue (${periodLabel})`,
      value: formatINR(stats.netSubRevenuePaise),
      icon: <GmvIcon />,
      color: '#0284C7',
      bg: '#E0F2FE',
      accent: 'linear-gradient(90deg, #0284C7, #38BDF8)',
    },
    {
      label: `Rental GMV (${periodLabel})`,
      value: formatINR(stats.grossRentalVolumePaise),
      icon: <GmvIcon />,
      color: '#2563EB',
      bg: '#DBEAFE',
      accent: 'linear-gradient(90deg, #2563EB, #60A5FA)',
    },
    {
      label: 'Equip / Assets',
      value: `${stats.totalEquipment || 0} / ${stats.totalAssets || 0}`,
      icon: <EquipIcon />,
      color: '#7C3AED',
      bg: '#F3E8FF',
      accent: 'linear-gradient(90deg, #7C3AED, #A78BFA)',
    },
    {
      label: 'Open Tickets',
      value: stats.openTicketsCount || 0,
      icon: <SupportIcon />,
      color: '#EA580C',
      bg: '#FFEDD5',
      accent: 'linear-gradient(90deg, #EA580C, #FB923C)',
    },
  ];

  return (
    <Stack spacing={3}>
      {error && (
        <Alert
          severity="error"
          onClose={() => setError('')}
          action={
            <Button color="inherit" size="small" onClick={() => load(false)}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {/* Header & Quick Shortcuts */}
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
        <div>
          <Typography variant="h5" fontWeight={800}>
            Super Admin Command Center
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Real-time SaaS revenue, approvals, tenant volume, and platform health
          </Typography>
        </div>

        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
          {[
            { label: 'Today', value: 'today' },
            { label: 'Week', value: 'week' },
            { label: 'Month', value: 'month' },
            { label: 'This Year', value: 'year' },
            { label: 'All Time', value: 'all' },
          ].map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              clickable
              color={period === opt.value ? 'primary' : 'default'}
              variant={period === opt.value ? 'filled' : 'outlined'}
              onClick={() => setPeriod(opt.value)}
            />
          ))}
          <Button size="small" variant="outlined" onClick={() => navigate('/businesses')}>
            Review Businesses
          </Button>
          <Button size="small" variant="contained" onClick={() => navigate('/support')}>
            Tickets ({stats.openTicketsCount || 0})
          </Button>
        </Stack>
      </Stack>

      {/* 8 KPI Cards */}
      <Grid container spacing={2}>
        {cards.map((c) => (
          <Grid key={c.label} size={{ xs: 6, sm: 4, lg: 3 }}>
            <Card
              sx={{
                height: '100%',
                overflow: 'hidden',
                '&:hover': { transform: 'translateY(-3px)', boxShadow: '0 10px 25px -5px rgba(15,23,42,0.1)' },
              }}
            >
              <Box sx={{ height: 4, background: c.accent }} />
              <CardContent sx={{ p: 2.2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <div>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      {c.label}
                    </Typography>
                    <Typography variant="h5" fontWeight={800} mt={0.4}>
                      {c.value}
                    </Typography>
                  </div>
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 2.5,
                      bgcolor: c.bg,
                      color: c.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {c.icon}
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Charts Row */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} mb={2.5}>
                <div>
                  <Typography variant="subtitle1" fontWeight={800}>
                    7-Day Platform Activity
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Toggle between daily bookings and rental GMV (₹)
                  </Typography>
                </div>
                <Stack direction="row" spacing={1}>
                  <Chip
                    size="small"
                    label="Bookings"
                    clickable
                    color={chartMetric === 'bookings' ? 'primary' : 'default'}
                    variant={chartMetric === 'bookings' ? 'filled' : 'outlined'}
                    onClick={() => setChartMetric('bookings')}
                  />
                  <Chip
                    size="small"
                    label="Revenue (₹)"
                    clickable
                    color={chartMetric === 'revenue' ? 'secondary' : 'default'}
                    variant={chartMetric === 'revenue' ? 'filled' : 'outlined'}
                    onClick={() => setChartMetric('revenue')}
                  />
                </Stack>
              </Stack>

              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  height: 200,
                  pt: 3,
                  px: 1,
                  borderBottom: '1px solid #E2E8F0',
                  gap: 1.5,
                }}
              >
                {dailyTrend.map((d) => {
                  const val = chartMetric === 'bookings' ? d.bookings : d.revenueRupees;
                  const barHeight = Math.max(10, Math.round((val / maxVal) * 150));
                  return (
                    <Tooltip
                      key={d.label}
                      title={`${d.label}: ${d.bookings} bookings • ₹${d.revenueRupees.toLocaleString('en-IN')}`}
                    >
                      <Stack alignItems="center" sx={{ flex: 1, cursor: 'pointer' }}>
                        <Typography variant="caption" fontWeight={700} color="primary.main" mb={0.5} sx={{ fontSize: 10 }}>
                          {chartMetric === 'bookings' ? val : `₹${val}`}
                        </Typography>
                        <Box
                          sx={{
                            width: '100%',
                            maxWidth: 40,
                            height: barHeight,
                            borderRadius: '10px 10px 0 0',
                            background:
                              chartMetric === 'bookings'
                                ? 'linear-gradient(180deg, #4F46E5 0%, #818CF8 100%)'
                                : 'linear-gradient(180deg, #0D9488 0%, #2DD4BF 100%)',
                            transition: 'height 0.3s ease',
                          }}
                        />
                      </Stack>
                    </Tooltip>
                  );
                })}
              </Box>
              <Stack direction="row" justifyContent="space-between" px={1} mt={1.2}>
                {dailyTrend.map((d) => (
                  <Typography
                    key={d.label}
                    variant="caption"
                    color="text.secondary"
                    sx={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: 600 }}
                  >
                    {d.label}
                  </Typography>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="subtitle1" fontWeight={800} mb={2}>
                Businesses by Category
              </Typography>
              <Stack spacing={2} mb={3}>
                {(charts?.categoryDistribution || []).map((cat) => {
                  const pct = Math.round((cat.count / totalCatCount) * 100);
                  return (
                    <Box key={cat.name}>
                      <Stack direction="row" justifyContent="space-between" mb={0.6}>
                        <Typography variant="body2" fontWeight={600}>{cat.name}</Typography>
                        <Typography variant="body2" fontWeight={700} color="primary.main">
                          {cat.count} ({pct}%)
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={pct}
                        sx={{ height: 8, borderRadius: 4, bgcolor: '#F1F5F9' }}
                      />
                    </Box>
                  );
                })}
              </Stack>

              <Typography variant="subtitle1" fontWeight={800} mb={1.5}>
                Subscriptions Summary
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip label={`Active: ${stats.activeSubscriptions}`} color="success" variant="outlined" />
                <Chip label={`Trials: ${stats.trialSubscriptions}`} color="info" variant="outlined" />
                <Chip label={`Expiring (7d): ${stats.expiringSoonCount || 0}`} color="warning" variant="outlined" />
                {(charts?.planDistribution || []).map((p) => (
                  <Chip key={p.name} label={`${p.name}: ${p.count}`} variant="outlined" />
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Top Businesses & Expiring Subscriptions */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="subtitle1" fontWeight={800}>
                  Top Active Businesses ({periodLabel})
                </Typography>
                <Button size="small" onClick={() => navigate('/businesses')}>View All</Button>
              </Stack>
              <Stack spacing={1.2}>
                {topBusinesses.map((b, idx) => (
                  <Stack
                    key={b._id}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.default' }}
                  >
                    <div>
                      <Typography variant="body2" fontWeight={700}>
                        #{idx + 1} {b.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {b.town} • {b.bookings} booking(s)
                      </Typography>
                    </div>
                    <Typography variant="body2" fontWeight={800} color="primary.main">
                      {formatINR(b.revenuePaise)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="subtitle1" fontWeight={800}>
                  Expiring Subscriptions (Next 7 Days)
                </Typography>
                <Button size="small" onClick={() => navigate('/subscriptions')}>Manage</Button>
              </Stack>
              <Stack spacing={1.2}>
                {expiringSoon.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No subscriptions expiring in the next 7 days.
                  </Typography>
                ) : (
                  expiringSoon.map((s) => (
                    <Stack
                      key={s._id}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{
                        p: 1.5,
                        border: '1px solid',
                        borderColor: 'warning.main',
                        borderRadius: '12px',
                        bgcolor: 'action.hover',
                      }}
                    >
                      <div>
                        <Typography variant="body2" fontWeight={700}>
                          {s.businessId?.name || 'Business'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {s.planId?.name} • Expires {new Date(s.renewalDate).toLocaleDateString('en-IN')}
                        </Typography>
                      </div>
                      <Button size="small" variant="contained" disabled={actionLoading} onClick={() => handleQuickExtend(s._id)}>
                        +30 Days
                      </Button>
                    </Stack>
                  ))
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Recent Registrations, Support Tickets & Audit Trail */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="subtitle1" fontWeight={800} mb={2}>
                Recent Business Registrations
              </Typography>
              <Stack spacing={1.5}>
                {recentBusinesses.map((b) => (
                  <Stack
                    key={b._id}
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ sm: 'center' }}
                    spacing={1.5}
                    sx={{ p: 1.8, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.default' }}
                  >
                    <div>
                      <Stack direction="row" spacing={1.2} alignItems="center" mb={0.3}>
                        <Typography fontWeight={800}>{b.name}</Typography>
                        <StatusPill status={b.status} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {b.ownerId?.name} ({b.phone}) • {b.town}, {b.district}
                      </Typography>
                    </div>
                    <StatusActionButtons
                      status={b.status}
                      onApprove={() =>
                        setStatusConfirm({
                          id: b._id,
                          status: 'active',
                          title: `Approve "${b.name}"?`,
                          message: 'Activate this business account?',
                          confirmText: 'Approve',
                          variant: 'success',
                        })
                      }
                      onSuspend={() =>
                        setStatusConfirm({
                          id: b._id,
                          status: 'suspended',
                          title: `Suspend "${b.name}"?`,
                          message: 'Block access for this business?',
                          confirmText: 'Suspend',
                          variant: 'warning',
                        })
                      }
                      onActivate={() =>
                        setStatusConfirm({
                          id: b._id,
                          status: 'active',
                          title: `Activate "${b.name}"?`,
                          message: 'Restore access for this business?',
                          confirmText: 'Activate',
                          variant: 'success',
                        })
                      }
                    />
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="subtitle1" fontWeight={800}>
                  Open Support & Recent Audit
                </Typography>
                <Button size="small" onClick={() => navigate('/audit-logs')}>Audit Logs</Button>
              </Stack>
              <Stack spacing={1.2} mb={2.5}>
                {recentTickets.map((t) => (
                  <Stack
                    key={t._id}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ p: 1.3, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.default' }}
                  >
                    <div>
                      <Typography variant="body2" fontWeight={700}>{t.ticketNumber} — {t.subject}</Typography>
                      <Typography variant="caption" color="text.secondary">{t.businessId?.name}</Typography>
                    </div>
                    <StatusPill status={t.status} />
                  </Stack>
                ))}
              </Stack>

              <Typography variant="subtitle2" fontWeight={700} mb={1.2}>
                Latest Platform Activity
              </Typography>
              <Stack spacing={1.2}>
                {recentAudits.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No recent activity recorded yet.
                  </Typography>
                ) : (
                  recentAudits.slice(0, 4).map((a) => (
                    <Stack
                      key={a._id}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{
                        p: 1.4,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: '12px',
                        bgcolor: 'background.default',
                      }}
                    >
                      <Stack direction="row" spacing={1.2} alignItems="center">
                        <Chip
                          size="small"
                          label={a.scope || 'platform'}
                          color={a.scope === 'platform' ? 'primary' : 'secondary'}
                          variant="outlined"
                        />
                        <div>
                          <Typography variant="body2" fontWeight={700}>
                            {a.action}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {a.actorName || 'System'} • {a.targetType}
                          </Typography>
                        </div>
                      </Stack>
                      <Typography variant="caption" color="text.secondary" fontWeight={600}>
                        {new Date(a.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </Typography>
                    </Stack>
                  ))
                )}
              </Stack>

              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.2} mt={2.5}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Recent Subscription Refunds ({stats.refundsCount || 0} • {formatINR(stats.refundsTotalPaise)})
                </Typography>
                <Button size="small" onClick={() => navigate('/subscriptions')}>View All</Button>
              </Stack>
              <Stack spacing={1}>
                {recentRefunds.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No subscription refunds yet.
                  </Typography>
                ) : (
                  recentRefunds.slice(0, 3).map((r) => (
                    <Stack
                      key={r._id}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{
                        p: 1.2,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: '12px',
                        bgcolor: 'background.default',
                      }}
                    >
                      <div>
                        <Typography variant="body2" fontWeight={700}>
                          {r.businessId?.name || 'Business'} — {r.planName || 'Plan'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {r.notes || 'Refund'} • {new Date(r.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                      </div>
                      <Chip size="small" label={formatINR(r.amountPaise)} color="warning" variant="outlined" />
                    </Stack>
                  ))
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <ConfirmDeleteDialog
        open={!!statusConfirm}
        title={statusConfirm?.title}
        message={statusConfirm?.message}
        confirmText={statusConfirm?.confirmText}
        variant={statusConfirm?.variant}
        loading={actionLoading}
        onClose={() => setStatusConfirm(null)}
        onConfirm={async () => {
          const ok = await handleQuickStatus(statusConfirm.id, statusConfirm.status);
          if (ok) setStatusConfirm(null);
        }}
      />
    </Stack>
  );
}
