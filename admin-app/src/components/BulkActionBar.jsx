import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import {
  CheckCircleOutline as EnableIcon,
  Block as DisableIcon,
  DeleteOutline as DeleteIcon,
  Close as CloseIcon,
} from '@mui/icons-material';

export function BulkActionBar({
  selectedCount,
  onClear,
  onEnable,
  onDisable,
  onDelete,
  enableLabel = 'Enable',
  disableLabel = 'Disable',
}) {
  if (!selectedCount) return null;

  return (
    <Paper
      elevation={0}
      sx={{
        p: 1.5,
        px: 2.5,
        borderRadius: 3,
        bgcolor: '#0F172A',
        color: '#F8FAFC',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Typography variant="body2" fontWeight={700}>
          {selectedCount} item{selectedCount > 1 ? 's' : ''} selected
        </Typography>
        <Button
          size="small"
          onClick={onClear}
          startIcon={<CloseIcon fontSize="small" />}
          sx={{ color: '#94A3B8', '&:hover': { color: '#fff' } }}
        >
          Clear
        </Button>
      </Stack>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {onEnable && (
          <Button
            size="small"
            variant="contained"
            color="success"
            startIcon={<EnableIcon fontSize="small" />}
            onClick={onEnable}
          >
            {enableLabel}
          </Button>
        )}
        {onDisable && (
          <Button
            size="small"
            variant="contained"
            color="warning"
            startIcon={<DisableIcon fontSize="small" />}
            onClick={onDisable}
          >
            {disableLabel}
          </Button>
        )}
        {onDelete && (
          <Button
            size="small"
            variant="contained"
            color="error"
            startIcon={<DeleteIcon fontSize="small" />}
            onClick={onDelete}
          >
            Delete Selected
          </Button>
        )}
      </Box>
    </Paper>
  );
}

