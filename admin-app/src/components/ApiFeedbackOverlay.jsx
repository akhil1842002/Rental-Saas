import { useEffect, useState } from 'react';
import { Alert, Backdrop, Box, CircularProgress, LinearProgress, Paper, Snackbar, Typography } from '@mui/material';
import { subscribeApiFeedback } from '../api/client.js';

export function ApiFeedbackOverlay() {
  const [state, setState] = useState({ activeRequests: 0, activeMutations: 0 });
  const [toast, setToast] = useState(null);

  useEffect(() => {
    return subscribeApiFeedback(({ activeRequests, activeMutations, toast: nextToast }) => {
      setState({ activeRequests, activeMutations });
      if (nextToast) setToast(nextToast);
    });
  }, []);

  return (
    <>
      {state.activeRequests > 0 && (
        <Box sx={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2100 }}>
          <LinearProgress color="primary" sx={{ height: 3 }} />
        </Box>
      )}

      <Backdrop
        open={state.activeMutations > 0}
        sx={{
          zIndex: 2050,
          color: '#fff',
          bgcolor: 'rgba(15, 23, 42, 0.28)',
          backdropFilter: 'blur(1px)',
        }}
      >
        <Paper
          elevation={6}
          sx={{
            px: 3,
            py: 2,
            borderRadius: 3,
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
          }}
        >
          <CircularProgress size={22} />
          <Typography variant="body2" fontWeight={700}>
            Processing...
          </Typography>
        </Paper>
      </Backdrop>

      <Snackbar
        key={toast?.id}
        open={Boolean(toast)}
        autoHideDuration={3500}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ mt: 1 }}
      >
        {toast ? (
          <Alert
            onClose={() => setToast(null)}
            severity={toast.severity}
            variant="filled"
            elevation={6}
            sx={{ width: '100%', fontWeight: 600 }}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </>
  );
}

