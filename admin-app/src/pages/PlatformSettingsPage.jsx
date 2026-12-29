import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  FormControlLabel,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { adminApi } from '../api/client.js';

export function PlatformSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadSettings = () => {
    setLoadError('');
    adminApi
      .get('/admin/settings')
      .then((res) => setSettings(res.data.settings))
      .catch((err) => setLoadError(err.response?.data?.error || 'Could not load platform settings'));
  };

  useEffect(() => {
    loadSettings();
  }, []);

  if (loadError) {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={loadSettings}>
            Retry
          </Button>
        }
      >
        {loadError}
      </Alert>
    );
  }

  if (!settings) {
    return (
      <Box sx={{ width: '100%', py: 2 }}>
        <LinearProgress />
      </Box>
    );
  }

  const updateField = (patch) => {
    setSaved(false);
    setSaveError('');
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (saving) return;
    setSaved(false);
    setSaveError('');
    setSaving(true);
    try {
      const { _id, key, createdAt, updatedAt, __v, ...editable } = settings;
      await adminApi.patch('/admin/settings', {
        ...editable,
        platformName: (editable.platformName || '').trim(),
        supportEmail: (editable.supportEmail || '').trim(),
        supportPhone: (editable.supportPhone || '').trim(),
      });
      setSaved(true);
    } catch (err) {
      setSaveError(err.response?.data?.error || 'Failed to save platform settings');
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = (flagKey) => {
    setSaved(false);
    setSaveError('');
    setSettings((prev) => ({
      ...prev,
      featureFlags: {
        ...prev.featureFlags,
        [flagKey]: !prev.featureFlags?.[flagKey],
      },
    }));
  };

  return (
    <Grid container spacing={3}>
      {(saved || saveError) && (
        <Grid size={{ xs: 12 }}>
          {saved && <Alert severity="success">Platform settings updated</Alert>}
          {saveError && <Alert severity="error">{saveError}</Alert>}
        </Grid>
      )}
      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" fontWeight={700} mb={2}>
              Platform Settings
            </Typography>
            <form onSubmit={handleSave}>
              <Stack spacing={2}>
                <TextField
                  label="Platform Name"
                  value={settings.platformName || ''}
                  onChange={(e) => updateField({ platformName: e.target.value })}
                />
                <TextField
                  label="Support Email"
                  value={settings.supportEmail || ''}
                  onChange={(e) => updateField({ supportEmail: e.target.value })}
                />
                <TextField
                  label="Support Phone"
                  value={settings.supportPhone || ''}
                  onChange={(e) => updateField({ supportPhone: e.target.value })}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={saving}
                  startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  {saving ? 'Saving...' : 'Save Settings'}
                </Button>
              </Stack>
            </form>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" fontWeight={700} mb={2}>
              Feature Flags
            </Typography>
            <Stack spacing={1}>
              <FormControlLabel
                control={
                  <Switch
                    checked={!!settings.featureFlags?.enableTamilUi}
                    onChange={() => toggleFlag('enableTamilUi')}
                  />
                }
                label="Enable Tamil + English UI"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!settings.featureFlags?.enableWhatsAppApi}
                    onChange={() => toggleFlag('enableWhatsAppApi')}
                  />
                }
                label="Enable Automated WhatsApp API"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!settings.featureFlags?.enableMarketplace}
                    onChange={() => toggleFlag('enableMarketplace')}
                  />
                }
                label="Enable Public Marketplace (Phase 2)"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={!!settings.featureFlags?.enableCustomerApp}
                    onChange={() => toggleFlag('enableCustomerApp')}
                  />
                }
                label="Enable Customer Mobile App (Phase 2)"
              />
              <Button
                variant="contained"
                disabled={saving}
                onClick={handleSave}
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                sx={{ alignSelf: 'flex-start', mt: 1 }}
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}

