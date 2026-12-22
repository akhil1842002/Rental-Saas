import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { adminApi } from '../api/client.js';
import { exportToCsv } from '../utils/csvExport.js';
import { AdminPagination } from '../components/AdminPagination.jsx';

export function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    adminApi
      .get('/admin/audit-logs', {
        params: { page: page + 1, limit: rowsPerPage, scope },
      })
      .then((res) => {
        setLogs(res.data.logs || []);
        setTotal(res.data.pagination?.total || 0);
      });
  }, [page, rowsPerPage, scope]);

  const filtered = search.trim()
    ? logs.filter((l) =>
        `${l.action} ${l.actorName} ${l.targetType}`.toLowerCase().includes(search.toLowerCase())
      )
    : logs;

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent sx={{ p: 2 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ sm: 'center' }}
            spacing={1.5}
          >
            <TextField
              size="small"
              placeholder="Filter by action or actor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ minWidth: { sm: 240 } }}
            />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {['all', 'platform', 'tenant'].map((sc) => (
                <Chip
                  key={sc}
                  label={sc.toUpperCase()}
                  clickable
                  color={scope === sc ? 'primary' : 'default'}
                  variant={scope === sc ? 'filled' : 'outlined'}
                  onClick={() => {
                    setPage(0);
                    setScope(sc);
                  }}
                />
              ))}
              <Button
                size="small"
                variant="outlined"
                onClick={() =>
                  exportToCsv(
                    'audit-logs.csv',
                    ['Scope', 'Action', 'Actor', 'Target', 'Timestamp'],
                    filtered.map((l) => [
                      l.scope,
                      l.action,
                      l.actorName || 'System',
                      l.targetType || '',
                      new Date(l.createdAt).toLocaleString('en-IN'),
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

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Scope</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Actor</TableCell>
                <TableCell>Target</TableCell>
                <TableCell>Details</TableCell>
                <TableCell align="right">Timestamp</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((log) => (
                <TableRow key={log._id} hover>
                  <TableCell>
                    <Chip
                      size="small"
                      label={log.scope}
                      color={log.scope === 'platform' ? 'primary' : 'secondary'}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>
                      {log.action}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{log.actorName || '-'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {log.targetType} ({log.targetId})
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {log.details && Object.keys(log.details).length
                        ? Object.entries(log.details)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(' • ')
                        : '-'}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="caption" color="text.secondary">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                    <Typography variant="body2" color="text.secondary" fontWeight={600}>
                      No audit logs found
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
    </Stack>
  );
}
