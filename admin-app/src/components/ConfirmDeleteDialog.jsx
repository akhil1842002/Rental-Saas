import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import {
  CheckCircleOutlineRounded as SuccessIcon,
  DeleteOutlineRounded as DeleteIcon,
  PauseCircleOutlineRounded as WarningIcon,
} from '@mui/icons-material';

export function ConfirmDeleteDialog({
  open,
  title,
  message,
  confirmText = 'Delete',
  variant = 'danger', // 'danger' | 'warning' | 'success'
  requireInputValue = '',
  requireInputLabel = '',
  requireInputPlaceholder = '',
  requireInputHelper = '',
  onClose,
  onConfirm,
  loading,
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [typedValue, setTypedValue] = useState('');

  useEffect(() => {
    setTypedValue('');
  }, [open, requireInputValue]);

  const needsMatch = Boolean(requireInputValue);
  const inputMatched = !needsMatch || typedValue.trim() === String(requireInputValue).trim();

  const palette = {
    danger: {
      bg: isDark ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2',
      color: isDark ? '#F87171' : '#DC2626',
      btn: 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
      icon: <DeleteIcon sx={{ fontSize: 30 }} />,
    },
    warning: {
      bg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7',
      color: isDark ? '#FBBF24' : '#D97706',
      btn: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
      icon: <WarningIcon sx={{ fontSize: 30 }} />,
    },
    success: {
      bg: isDark ? 'rgba(34, 197, 94, 0.18)' : '#DCFCE7',
      color: isDark ? '#4ADE80' : '#16A34A',
      btn: 'linear-gradient(135deg, #22C55E 0%, #16A34A 100%)',
      icon: <SuccessIcon sx={{ fontSize: 30 }} />,
    },
  };

  const cfg = palette[variant] || palette.danger;

  const handleClose = (event, reason) => {
    if (loading && (reason === 'backdropClick' || reason === 'escapeKeyDown')) return;
    if (loading) return;
    onClose?.(event, reason);
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      disableEscapeKeyDown={Boolean(loading)}
      fullWidth
      maxWidth="xs"
      PaperProps={{
        sx: {
          borderRadius: '22px',
          p: 1,
          border: '1px solid',
          borderColor: 'divider',
        },
      }}
    >
      <DialogContent sx={{ textAlign: 'center', pt: 3, pb: 3 }}>
        <Box
          sx={{
            width: 60,
            height: 60,
            borderRadius: '50%',
            mx: 'auto',
            mb: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: cfg.bg,
            color: cfg.color,
          }}
        >
          {cfg.icon}
        </Box>

        <Typography variant="h6" fontWeight={800} mb={1}>
          {title || 'Confirm Action'}
        </Typography>
        <Typography variant="body2" color="text.secondary" mb={needsMatch ? 2 : 3}>
          {message || 'Are you sure you want to proceed?'}
        </Typography>

        {needsMatch && (
          <TextField
            fullWidth
            size="small"
            autoFocus
            autoComplete="off"
            label={requireInputLabel || `Type "${requireInputValue}" to confirm`}
            placeholder={requireInputPlaceholder || requireInputValue}
            helperText={requireInputHelper}
            value={typedValue}
            disabled={loading}
            onChange={(e) => setTypedValue(e.target.value)}
            sx={{ mb: 2.5, textAlign: 'left' }}
          />
        )}

        <Stack direction="row" spacing={1.5}>
          <Button fullWidth onClick={handleClose} variant="outlined" size="large" disabled={loading}>
            Cancel
          </Button>
          <Button
            fullWidth
            onClick={() => onConfirm?.(typedValue.trim())}
            variant="contained"
            size="large"
            disabled={loading || !inputMatched}
            sx={{
              background: inputMatched ? cfg.btn : undefined,
              color: '#fff',
            }}
          >
            {loading ? 'Processing...' : confirmText}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
