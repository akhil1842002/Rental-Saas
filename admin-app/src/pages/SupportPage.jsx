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
  MenuItem,
  Stack,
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
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { BulkActionBar } from '../components/BulkActionBar.jsx';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog.jsx';
import { AdminPagination } from '../components/AdminPagination.jsx';
import { SoftIconActions, StatusPill } from '../components/StatusControls.jsx';

export function SupportPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [tickets, setTickets] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = (silent = false) => {
    adminApi
      .get('/admin/support', {
        params: { page: page + 1, limit: rowsPerPage, status: statusFilter, search },
        ...(silent ? { silent: true } : {}),
      })
      .then((res) => {
        setTickets(res.data.tickets || []);
        setTotal(res.data.pagination?.total || 0);
      });
  };

  useEffect(() => {
    setSelected([]);
  }, [page, rowsPerPage, statusFilter, search]);

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 15000);
    const onFocus = () => load(true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [page, rowsPerPage, statusFilter, search]);

  const updateTicket = async (id, status) => {
    await adminApi.patch(`/admin/support/${id}`, { status });
    load();
  };

  const handleSaveTicket = async (e) => {
    e.preventDefault();
    await adminApi.patch(`/admin/support/${editTarget._id}`, {
      status: editTarget.status,
      adminNotes: editTarget.adminNotes || '',
    });
    setEditTarget(null);
    load();
  };

  const handleDelete = async () => {
    await adminApi.post('/admin/support/bulk-action', { ids: [deleteTarget._id], action: 'delete' });
    setDeleteTarget(null);
    load();
  };

  const handleBulkAction = async (action) => {
    await adminApi.post('/admin/support/bulk-action', { ids: selected, action });
    setSelected([]);
    setBulkDeleteOpen(false);
    load();
  };

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1.5}>
            <TextField
              size="small"
              placeholder="Search ticket subject..."
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
              sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 220 } }}
            />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              {['all', 'open', 'in_progress', 'waiting_customer', 'resolved', 'closed'].map((st) => (
                <Chip
                  key={st}
                  label={st.replace('_', ' ').toUpperCase()}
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
                onClick={() =>
                  exportToCsv(
                    'support-tickets.csv',
                    ['Ticket #', 'Subject', 'Business', 'Priority', 'Status', 'Created'],
                    tickets.map((t) => [
                      t.ticketNumber,
                      t.subject,
                      t.businessId?.name || '',
                      t.priority,
                      t.status,
                      new Date(t.createdAt).toLocaleString('en-IN'),
                    ])
                  )
                }
              >
                Export CSV
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <BulkActionBar
        selectedCount={selected.length}
        onClear={() => setSelected([])}
        enableLabel="Resolve Selected"
        disableLabel="Close Selected"
        onEnable={() => handleBulkAction('resolve')}
        onDisable={() => handleBulkAction('close')}
        onDelete={() => setBulkDeleteOpen(true)}
      />

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={tickets.length > 0 && selected.length === tickets.length}
                    indeterminate={selected.length > 0 && selected.length < tickets.length}
                    onChange={(e) => setSelected(e.target.checked ? tickets.map((t) => t._id) : [])}
                  />
                </TableCell>
                <TableCell>Ticket</TableCell>
                <TableCell>Business</TableCell>
                <TableCell>Priority</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tickets.map((t) => (
                <TableRow key={t._id} hover selected={selected.includes(t._id)}>
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={selected.includes(t._id)}
                      onChange={() =>
                        setSelected((prev) =>
                          prev.includes(t._id) ? prev.filter((x) => x !== t._id) : [...prev, t._id]
                        )
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>
                      {t.ticketNumber} — {t.subject}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t.description || 'No description'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{t.businessId?.name || '-'}</Typography>
                    <Typography variant="caption" color="text.secondary">{t.createdBy?.phone || '-'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={t.priority} variant="outlined" />
                  </TableCell>
                  <TableCell>
                    <StatusPill status={t.status} />
                  </TableCell>
                  <TableCell align="right">
                    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                      {t.status !== 'resolved' && t.status !== 'closed' && (
                        <Button
                          size="small"
                          variant="contained"
                          sx={{
                            borderRadius: 99,
                            background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                          }}
                          onClick={() => updateTicket(t._id, 'resolved')}
                        >
                          Resolve
                        </Button>
                      )}
                      <SoftIconActions
                        onEdit={() => setEditTarget({ ...t })}
                        onDelete={() => setDeleteTarget(t)}
                      />
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {tickets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                    <Typography color="text.secondary" fontWeight={600}>
                      No support tickets found
                    </Typography>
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
        <form onSubmit={handleSaveTicket}>
          <DialogTitle sx={{ fontWeight: 800 }}>
            Manage Ticket {editTarget?.ticketNumber}
          </DialogTitle>
          <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2.5}>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>{editTarget?.subject}</Typography>
                <Typography variant="body2" color="text.secondary" mt={0.5}>
                  {editTarget?.description || 'No additional description provided.'}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                  Business: {editTarget?.businessId?.name} ({editTarget?.createdBy?.phone})
                </Typography>
              </Box>
              <TextField
                select
                fullWidth
                label="Ticket Status"
                value={editTarget?.status || 'open'}
                onChange={(e) => setEditTarget({ ...editTarget, status: e.target.value })}
              >
                <MenuItem value="open">Open</MenuItem>
                <MenuItem value="in_progress">In Progress</MenuItem>
                <MenuItem value="waiting_customer">Waiting for Customer</MenuItem>
                <MenuItem value="resolved">Resolved</MenuItem>
                <MenuItem value="closed">Closed</MenuItem>
              </TextField>
              <TextField
                fullWidth
                multiline
                rows={4}
                label="Admin Resolution / Internal Notes"
                placeholder="Write resolution details or internal notes..."
                value={editTarget?.adminNotes || ''}
                onChange={(e) => setEditTarget({ ...editTarget, adminNotes: e.target.value })}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={() => setEditTarget(null)} variant="outlined" size="large">Cancel</Button>
            <Button type="submit" variant="contained" size="large">Update Ticket</Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete Ticket"
        message={`Delete ticket ${deleteTarget?.ticketNumber}?`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        title="Bulk Delete Tickets"
        message={`Delete ${selected.length} selected ticket(s)?`}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => handleBulkAction('delete')}
      />
    </Stack>
  );
}
