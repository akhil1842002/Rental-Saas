import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { AdminPanelSettings as AdminIcon } from '@mui/icons-material';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import { adminApi } from '../api/client.js';

export function AdminLoginPage() {
  const { login } = useAdminAuth();
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [forgotErr, setForgotErr] = useState('');
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [forgotLoading, setForgotLoading] = useState(false);

  const resetForgotState = (initialPhone = '') => {
    setForgotPhone(initialPhone);
    setForgotOtp('');
    setNewPassword('');
    setForgotErr('');
    setForgotMsg('');
    setForgotStep(1);
  };

  const closeForgotModal = () => {
    if (forgotLoading) return;
    setForgotOpen(false);
    resetForgotState('');
  };

  useEffect(() => {
    if (forgotCooldown <= 0) return undefined;
    const id = setInterval(() => {
      setForgotCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [forgotCooldown > 0]);

  const handleSendOtp = async () => {
    if (forgotCooldown > 0 || forgotLoading) return;
    const target = forgotPhone.trim();
    if (!target) {
      setForgotErr('Enter your admin phone or email');
      return;
    }
    setForgotErr('');
    setForgotMsg('');
    setForgotLoading(true);
    try {
      const res = await adminApi.post('/auth/forgot-password', { phoneOrEmail: target });
      setForgotStep(2);
      setForgotCooldown(Number(res.data?.cooldownSeconds || 30));
      setForgotMsg(
        res.data.demoOtp
          ? `OTP generated: ${res.data.demoOtp} (valid 10 mins)`
          : res.data.message || 'OTP sent to your registered contact'
      );
    } catch (err) {
      if (err.response?.data?.code === 'SMS_OTP_UNAVAILABLE') {
        setForgotErr(
          'SMS OTP delivery is currently unavailable on this server. Instead of retrying OTP, reset your password using the server CLI script: node backend/src/scripts/reset-admin-password.js --user <phoneOrEmail> --password <newPassword>'
        );
        return;
      }
      const msg = String(err.response?.data?.error || 'Could not send OTP');
      const m = msg.match(/wait\s+(\d+)\s*s/i);
      if (m) setForgotCooldown(Number(m[1]));
      setForgotErr(msg);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (forgotLoading) return;
    const target = forgotPhone.trim();
    const otp = forgotOtp.trim();
    const pwd = newPassword;
    if (!target) {
      setForgotErr('Admin phone or email is required');
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      setForgotErr('Enter a valid 6-digit OTP');
      return;
    }
    if (pwd.length < 6) {
      setForgotErr('New password must be at least 6 characters');
      return;
    }
    setForgotErr('');
    setForgotLoading(true);
    try {
      await adminApi.post('/auth/reset-password', {
        phoneOrEmail: target,
        otp,
        newPassword: pwd,
      });
      setForgotOpen(false);
      resetForgotState('');
      setPhoneOrEmail(target);
      setPassword('');
    } catch (err) {
      setForgotErr(err.response?.data?.error || 'Password reset failed');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(phoneOrEmail, password);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
        bgcolor: '#0F172A',
      }}
    >
      <Card sx={{ width: '100%', maxWidth: 400, p: 1 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} alignItems="center" mb={2.5}>
            <AdminIcon color="secondary" sx={{ fontSize: 36 }} />
            <div>
              <Typography variant="h5" fontWeight={800}>
                Super Admin Portal
              </Typography>
              <Typography variant="body2" color="text.secondary">
                RentFlow Platform Control
              </Typography>
            </div>
          </Stack>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <form onSubmit={handleSubmit}>
            <Stack spacing={2}>
              <TextField
                required
                label="Admin Phone or Email"
                value={phoneOrEmail}
                onChange={(e) => setPhoneOrEmail(e.target.value)}
              />
              <TextField
                required
                type="password"
                label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" variant="contained" size="large" disabled={loading}>
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
              <Button
                size="small"
                variant="text"
                onClick={() => {
                  resetForgotState(phoneOrEmail);
                  setForgotOpen(true);
                }}
              >
                Forgot Password?
              </Button>
              {import.meta.env.DEV && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setPhoneOrEmail('9000000000');
                    setPassword('Admin@123');
                  }}
                >
                  Use Demo Super Admin (9000000000 / Admin@123)
                </Button>
              )}
            </Stack>
          </form>
        </CardContent>
      </Card>

      <Dialog open={forgotOpen} onClose={closeForgotModal} maxWidth="xs" fullWidth>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (forgotStep === 1) handleSendOtp();
            else handleResetPassword();
          }}
        >
          <DialogTitle fontWeight={800}>Reset Admin Password</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {forgotErr && <Alert severity="error" sx={{ overflowWrap: 'anywhere' }}>{forgotErr}</Alert>}
              {forgotMsg && <Alert severity="info">{forgotMsg}</Alert>}
              <TextField
                fullWidth
                label="Admin Phone or Email"
                value={forgotPhone}
                onChange={(e) => setForgotPhone(e.target.value)}
                disabled={forgotStep === 2 || forgotLoading}
              />
              {forgotStep === 2 && (
                <>
                  <TextField
                    fullWidth
                    label="6-Digit OTP"
                    value={forgotOtp}
                    disabled={forgotLoading}
                    onChange={(e) => setForgotOtp(e.target.value)}
                  />
                  <TextField
                    fullWidth
                    type="password"
                    label="New Password (min 6 chars)"
                    value={newPassword}
                    disabled={forgotLoading}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeForgotModal} disabled={forgotLoading}>Cancel</Button>
            {forgotStep === 1 ? (
              <Button type="submit" variant="contained" disabled={forgotLoading || !forgotPhone.trim() || forgotCooldown > 0}>
                {forgotLoading ? 'Sending...' : forgotCooldown > 0 ? `Wait ${forgotCooldown}s` : 'Send OTP'}
              </Button>
            ) : (
              <>
                <Button variant="text" onClick={handleSendOtp} disabled={forgotLoading || forgotCooldown > 0}>
                  {forgotCooldown > 0 ? `Resend (${forgotCooldown}s)` : 'Resend OTP'}
                </Button>
                <Button type="submit" variant="contained" disabled={forgotLoading}>
                  {forgotLoading ? 'Resetting...' : 'Reset Password'}
                </Button>
              </>
            )}
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}

