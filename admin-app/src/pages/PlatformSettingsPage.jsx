import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CircularProgress,
  FormControlLabel,
  Grid2 as Grid,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { adminApi } from '../api/client.js';

export function PlatformSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminApi.get('/admin/settings').then((res) => setSettings(res.data.settings));
  }, []);

  if (!settings) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaved(false);
    setSaving(true);
    try {
      await adminApi.patch('/admin/settings', settings);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = (key) => {
    setSettings({
      ...settings,
      featureFlags: {
        ...settings.featureFlags,
        [key]: !settings.featureFlags?.[key],
      },
    });
  };

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" fontWeight={700} mb={2}>
              Platform Settings
            </Typography>
            {saved && <Alert severity="success" sx={{ mb: 2 }}>Platform settings updated</Alert>}
            <form onSubmit={handleSave}>
              <Stack spacing={2}>
                <TextField
                  label="Platform Name"
                  value={settings.platformName || ''}
                  onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
                />
                <TextField
                  label="Support Email"
                  value={settings.supportEmail || ''}
                  onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
                />
                <TextField
                  label="Support Phone"
                  value={settings.supportPhone || ''}
                  onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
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
            </Stack>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}

