import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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

export function SubscriptionsPage() {
  const [activeTab, setActiveTab] = useState(0); // 0 = Subscriptions, 1 = Refunds

  const [subscriptions, setSubscriptions] = useState([]);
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
  const [approveRefundConfirm, setApproveRefundConfirm] = useState(null);
  const [editRefundTarget, setEditRefundTarget] = useState(null);
  const [editRefundStatus, setEditRefundStatus] = useState('processing');
  const [editRefundReason, setEditRefundReason] = useState('');
  const [detailRefund, setDetailRefund] = useState(null);

  const loadSubscriptions = () => {
    adminApi
      .get('/admin/subscriptions', {
        params: { page: page + 1, limit: rowsPerPage, status: statusFilter },
      })
      .then((res) => {
        setSubscriptions(res.data.subscriptions || []);
        setTotal(res.data.pagination?.total || 0);
      });
  };

  const loadRefunds = () => {
    adminApi
      .get('/admin/refunds', {
        params: { page: refundPage + 1, limit: refundRowsPerPage },
      })
      .then((res) => {
        setRefunds(res.data.refunds || []);
        setRefundTotal(res.data.pagination?.total || 0);
      });
  };

  const loadAll = () => {
    loadSubscriptions();
    loadRefunds();
  };

  useEffect(() => {
    loadSubscriptions();
  }, [page, rowsPerPage, statusFilter]);

  useEffect(() => {
    loadRefunds();
  }, [refundPage, refundRowsPerPage]);

  useEffect(() => {
    const timer = setInterval(() => {
      loadSubscriptions();
      loadRefunds();
    }, 15000);
    const onFocus = () => {
      loadSubscriptions();
      loadRefunds();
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
    await adminApi.post(`/admin/subscriptions/${s._id}/refund`, {
      notes: 'Refund issued by Super Admin',
    });
    loadAll();
  };

  const approveRefund = async (r) => {
    await adminApi.post(`/admin/refunds/${r._id}/approve`);
    loadAll();
  };

  const openEditRefund = (r) => {
    setEditRefundTarget(r);
    setEditRefundStatus(r.status || 'pending');
    setEditRefundReason(r.adminReason || r.notes || '');
  };

  const saveRefundUpdate = async () => {
    if (!editRefundTarget) return;
    try {
      await adminApi.patch(`/admin/refunds/${editRefundTarget._id}`, {
        status: editRefundStatus,
        reason: editRefundReason,
      });
      setEditRefundTarget(null);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Could not update refund status');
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
                        Math.round((r.amountPaise || 0) / 100),
                        r.notes || '',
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
                        {new Date(s.renewalDate).toLocaleDateString('en-IN')}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Updated: {formatDateTime(s.updatedAt || s.createdAt)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <StatusPill status={s.status} />
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                        <Button
                          size="small"
                          variant="outlined"
                          sx={{ borderRadius: 99 }}
                          onClick={() => extend30Days(s._id)}
                        >
                          +30 Days
                        </Button>
                        {s.status !== 'cancelled' && s.billingCycle !== 'trial' && (
                          <Button
                            size="small"
                            color="warning"
                            variant="outlined"
                            sx={{ borderRadius: 99 }}
                            onClick={() => setRefundConfirm(s)}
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

      <ConfirmDeleteDialog
        open={!!refundConfirm}
        title="Issue Subscription Refund?"
        message={`Refund ${formatINR(refundConfirm?.amountPaise || refundConfirm?.planId?.monthlyPricePaise || 0)} to "${refundConfirm?.businessId?.name}" and cancel their subscription? The owner will be notified.`}
        confirmText="Issue Refund"
        variant="warning"
        onClose={() => setRefundConfirm(null)}
        onConfirm={async () => {
          await issueRefund(refundConfirm);
          setRefundConfirm(null);
        }}
      />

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

      <Dialog open={!!editRefundTarget} onClose={() => setEditRefundTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Update Refund Status</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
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
          <Button onClick={() => setEditRefundTarget(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveRefundUpdate}>
            Save & Notify Owner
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
