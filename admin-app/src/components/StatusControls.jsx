import { Box, Button, IconButton, Tooltip, useTheme } from '@mui/material';
import {
  CheckCircle as ApproveIcon,
  PauseCircleOutline as SuspendIcon,
  PlayCircleOutline as ActivateIcon,
  EditOutlined as EditIcon,
  DeleteOutline as DeleteIcon,
  VisibilityOutlined as ViewIcon,
} from '@mui/icons-material';

const LIGHT_STYLES = {
  active: { bg: '#DCFCE7', color: '#15803D', dot: '#16A34A', label: 'Active' },
  enabled: { bg: '#DCFCE7', color: '#15803D', dot: '#16A34A', label: 'Enabled' },
  resolved: { bg: '#DCFCE7', color: '#15803D', dot: '#16A34A', label: 'Resolved' },
  succeeded: { bg: '#DCFCE7', color: '#15803D', dot: '#16A34A', label: 'Succeeded' },
  refunded: { bg: '#DCFCE7', color: '#15803D', dot: '#16A34A', label: 'Refunded' },
  pending: { bg: '#FEF3C7', color: '#B45309', dot: '#D97706', label: 'Pending' },
  trialing: { bg: '#DBEAFE', color: '#1D4ED8', dot: '#2563EB', label: 'Trialing' },
  processing: { bg: '#DBEAFE', color: '#1D4ED8', dot: '#2563EB', label: 'Processing' },
  open: { bg: '#FEF3C7', color: '#B45309', dot: '#D97706', label: 'Open' },
  in_progress: { bg: '#E0E7FF', color: '#4338CA', dot: '#4F46E5', label: 'In Progress' },
  waiting_customer: { bg: '#FFEDD5', color: '#C2410C', dot: '#EA580C', label: 'Waiting' },
  expiring: { bg: '#FFEDD5', color: '#C2410C', dot: '#EA580C', label: 'Expiring' },
  past_due: { bg: '#FFEDD5', color: '#C2410C', dot: '#EA580C', label: 'Past Due' },
  suspended: { bg: '#FEE2E2', color: '#B91C1C', dot: '#DC2626', label: 'Suspended' },
  failed: { bg: '#FEE2E2', color: '#B91C1C', dot: '#DC2626', label: 'Failed' },
  rejected: { bg: '#FEE2E2', color: '#B91C1C', dot: '#DC2626', label: 'Rejected' },
  expired: { bg: '#FEE2E2', color: '#B91C1C', dot: '#DC2626', label: 'Expired' },
  cancelled: { bg: '#F1F5F9', color: '#475569', dot: '#64748B', label: 'Cancelled' },
  disabled: { bg: '#F1F5F9', color: '#475569', dot: '#64748B', label: 'Disabled' },
  closed: { bg: '#F1F5F9', color: '#475569', dot: '#64748B', label: 'Closed' },
};

const DARK_STYLES = {
  active: { bg: 'rgba(34, 197, 94, 0.16)', color: '#4ADE80', dot: '#22C55E', label: 'Active' },
  enabled: { bg: 'rgba(34, 197, 94, 0.16)', color: '#4ADE80', dot: '#22C55E', label: 'Enabled' },
  resolved: { bg: 'rgba(34, 197, 94, 0.16)', color: '#4ADE80', dot: '#22C55E', label: 'Resolved' },
  succeeded: { bg: 'rgba(34, 197, 94, 0.16)', color: '#4ADE80', dot: '#22C55E', label: 'Succeeded' },
  refunded: { bg: 'rgba(34, 197, 94, 0.16)', color: '#4ADE80', dot: '#22C55E', label: 'Refunded' },
  pending: { bg: 'rgba(245, 158, 11, 0.18)', color: '#FBBF24', dot: '#F59E0B', label: 'Pending' },
  trialing: { bg: 'rgba(59, 130, 246, 0.18)', color: '#60A5FA', dot: '#3B82F6', label: 'Trialing' },
  processing: { bg: 'rgba(59, 130, 246, 0.18)', color: '#60A5FA', dot: '#3B82F6', label: 'Processing' },
  open: { bg: 'rgba(245, 158, 11, 0.18)', color: '#FBBF24', dot: '#F59E0B', label: 'Open' },
  in_progress: { bg: 'rgba(99, 102, 241, 0.2)', color: '#A5B4FC', dot: '#818CF8', label: 'In Progress' },
  waiting_customer: { bg: 'rgba(249, 115, 22, 0.18)', color: '#FB923C', dot: '#F97316', label: 'Waiting' },
  expiring: { bg: 'rgba(249, 115, 22, 0.18)', color: '#FB923C', dot: '#F97316', label: 'Expiring' },
  past_due: { bg: 'rgba(249, 115, 22, 0.18)', color: '#FB923C', dot: '#F97316', label: 'Past Due' },
  suspended: { bg: 'rgba(239, 68, 68, 0.18)', color: '#F87171', dot: '#EF4444', label: 'Suspended' },
  failed: { bg: 'rgba(239, 68, 68, 0.18)', color: '#F87171', dot: '#EF4444', label: 'Failed' },
  rejected: { bg: 'rgba(239, 68, 68, 0.18)', color: '#F87171', dot: '#EF4444', label: 'Rejected' },
  expired: { bg: 'rgba(239, 68, 68, 0.18)', color: '#F87171', dot: '#EF4444', label: 'Expired' },
  cancelled: { bg: 'rgba(148, 163, 184, 0.16)', color: '#CBD5E1', dot: '#94A3B8', label: 'Cancelled' },
  disabled: { bg: 'rgba(148, 163, 184, 0.16)', color: '#CBD5E1', dot: '#94A3B8', label: 'Disabled' },
  closed: { bg: 'rgba(148, 163, 184, 0.16)', color: '#CBD5E1', dot: '#94A3B8', label: 'Closed' },
};

const formatStatusLabel = (raw) =>
  String(raw || 'Unknown')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

export function StatusPill({ status, label }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const key = String(status || '').toLowerCase();
  const map = isDark ? DARK_STYLES : LIGHT_STYLES;
  const st = map[key] || {
    bg: map.disabled.bg,
    color: map.disabled.color,
    dot: map.disabled.dot,
    label: formatStatusLabel(status),
  };

  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.8,
        px: 1.4,
        py: 0.45,
        borderRadius: 99,
        bgcolor: st.bg,
        color: st.color,
        fontSize: '0.75rem',
        fontWeight: 700,
        lineHeight: 1.2,
      }}
    >
      <Box
        sx={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          bgcolor: st.dot,
        }}
      />
      {label || st.label}
    </Box>
  );
}

export function StatusActionButtons({ status, onApprove, onSuspend, onActivate }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  if (status === 'pending') {
    return (
      <Button
        size="small"
        variant="contained"
        startIcon={<ApproveIcon fontSize="small" />}
        onClick={onApprove}
        sx={{
          borderRadius: 99,
          px: 1.8,
          background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
          color: '#fff',
          '&:hover': {
            background: 'linear-gradient(135deg, #15803D 0%, #166534 100%)',
            transform: 'translateY(-1px)',
          },
        }}
      >
        Approve
      </Button>
    );
  }

  if (status === 'active') {
    return (
      <Button
        size="small"
        startIcon={<SuspendIcon fontSize="small" />}
        onClick={onSuspend}
        sx={{
          borderRadius: 99,
          px: 1.6,
          bgcolor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
          color: isDark ? '#FBBF24' : '#B45309',
          '&:hover': {
            bgcolor: isDark ? 'rgba(245, 158, 11, 0.28)' : '#FDE68A',
          },
        }}
      >
        Suspend
      </Button>
    );
  }

  return (
    <Button
      size="small"
      startIcon={<ActivateIcon fontSize="small" />}
      onClick={onActivate}
      sx={{
        borderRadius: 99,
        px: 1.6,
        bgcolor: isDark ? 'rgba(34, 197, 94, 0.16)' : '#DCFCE7',
        color: isDark ? '#4ADE80' : '#15803D',
        '&:hover': {
          bgcolor: isDark ? 'rgba(34, 197, 94, 0.28)' : '#BBF7D0',
        },
      }}
    >
      Activate
    </Button>
  );
}

export function SoftIconActions({ onView, onEdit, onDelete }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <Box sx={{ display: 'inline-flex', gap: 0.75 }}>
      {onView && (
        <Tooltip title="View Details">
          <IconButton
            size="small"
            onClick={onView}
            sx={{
              bgcolor: isDark ? 'rgba(148, 163, 184, 0.16)' : '#F1F5F9',
              color: isDark ? '#CBD5E1' : '#475569',
              borderRadius: 2.5,
              '&:hover': { bgcolor: isDark ? 'rgba(148, 163, 184, 0.28)' : '#E2E8F0' },
            }}
          >
            <ViewIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      {onEdit && (
        <Tooltip title="Edit">
          <IconButton
            size="small"
            onClick={onEdit}
            sx={{
              bgcolor: isDark ? 'rgba(99, 102, 241, 0.18)' : '#EEF2FF',
              color: isDark ? '#A5B4FC' : '#4F46E5',
              borderRadius: 2.5,
              '&:hover': { bgcolor: isDark ? 'rgba(99, 102, 241, 0.3)' : '#E0E7FF' },
            }}
          >
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      {onDelete && (
        <Tooltip title="Delete">
          <IconButton
            size="small"
            onClick={onDelete}
            sx={{
              bgcolor: isDark ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2',
              color: isDark ? '#F87171' : '#DC2626',
              borderRadius: 2.5,
              '&:hover': { bgcolor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA' },
            }}
          >
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
}
