import { Box, MenuItem, Pagination, Stack, TextField, Typography } from '@mui/material';

export function AdminPagination({
  total = 0,
  page = 0,
  rowsPerPage = 10,
  onPageChange,
  onRowsPerPageChange,
  options = [2, 5, 10, 25, 50],
  rowsPerPageOptions,
}) {
  const pageSizeOptions = rowsPerPageOptions || options;
  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));
  const start = total === 0 ? 0 : page * rowsPerPage + 1;
  const end = Math.min(total, (page + 1) * rowsPerPage);

  return (
    <Box
      sx={{
        px: { xs: 1.5, sm: 2.5 },
        py: 1.5,
        borderTop: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { xs: 'flex-start', sm: 'center' },
        justifyContent: 'space-between',
        gap: 1.5,
      }}
    >
      <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="caption" color="text.secondary" fontWeight={600}>
          Per page:
        </Typography>
        <TextField
          select
          size="small"
          value={rowsPerPage}
          onChange={(e) => onRowsPerPageChange(parseInt(e.target.value, 10))}
          sx={{ minWidth: 72 }}
        >
          {pageSizeOptions.map((opt) => (
            <MenuItem key={opt} value={opt}>
              {opt}
            </MenuItem>
          ))}
        </TextField>
        <Typography variant="caption" color="text.secondary" fontWeight={600}>
          Showing {start}–{end} of {total}
        </Typography>
      </Stack>

      <Pagination
        count={totalPages}
        page={Math.min(page + 1, totalPages)}
        onChange={(_, nextPage) => onPageChange(nextPage - 1)}
        color="primary"
        shape="rounded"
        size="small"
        showFirstButton
        showLastButton
        sx={{ maxWidth: '100%', '& .MuiPagination-ul': { flexWrap: 'wrap' } }}
      />
    </Box>
  );
}

