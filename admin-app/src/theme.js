import { createTheme } from '@mui/material/styles';

export function createAdminTheme(mode = 'light') {
  const isDark = mode === 'dark';

  return createTheme({
    palette: {
      mode,
      primary: {
        main: isDark ? '#818CF8' : '#4F46E5',
        light: '#A5B4FC',
        dark: '#4338CA',
      },
      secondary: {
        main: isDark ? '#2DD4BF' : '#0D9488',
      },
      background: {
        default: isDark ? '#090D16' : '#F1F5F9',
        paper: isDark ? '#111827' : '#FFFFFF',
      },
      text: {
        primary: isDark ? '#F8FAFC' : '#0F172A',
        secondary: isDark ? '#94A3B8' : '#64748B',
      },
      divider: isDark ? '#263248' : '#E2E8F0',
    },
    typography: {
      fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
      h4: { fontWeight: 800, letterSpacing: '-0.025em' },
      h5: { fontWeight: 700, letterSpacing: '-0.015em' },
      h6: { fontWeight: 700 },
      button: { textTransform: 'none', fontWeight: 600, letterSpacing: '0.01em' },
    },
    shape: { borderRadius: 14 },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          'input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active': {
            WebkitBoxShadow: `0 0 0 100px ${isDark ? '#111827' : '#FFFFFF'} inset !important`,
            WebkitTextFillColor: `${isDark ? '#F8FAFC' : '#0F172A'} !important`,
            transition: 'background-color 9999s ease-out 0s',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundImage: 'none',
            backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
            borderLeft: isDark ? '1px solid #263248' : '1px solid #E2E8F0',
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: 20,
            backgroundImage: 'none',
            border: isDark ? '1px solid #263248' : '1px solid #E2E8F0',
            boxShadow: isDark
              ? '0 4px 24px -2px rgba(0, 0, 0, 0.35)'
              : '0 4px 20px -2px rgba(15, 23, 42, 0.05)',
            transition: 'transform 0.18s ease, box-shadow 0.18s ease',
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          asterisk: {
            color: '#DC2626',
            fontWeight: 700,
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 10,
            paddingLeft: 16,
            paddingRight: 16,
            transition: 'all 0.15s ease-in-out',
          },
          containedPrimary: {
            background: 'linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)',
            color: '#FFFFFF',
            '&:hover': {
              background: 'linear-gradient(135deg, #4338CA 0%, #3730A3 100%)',
              transform: 'translateY(-1px)',
            },
          },
          outlined: {
            borderColor: isDark ? '#334155' : '#CBD5E1',
            backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
            '&:hover': {
              borderColor: isDark ? '#475569' : '#94A3B8',
              backgroundColor: isDark ? '#334155' : '#F8FAFC',
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontWeight: 600,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          head: {
            backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
            color: isDark ? '#94A3B8' : '#475569',
            fontWeight: 700,
            fontSize: '0.72rem',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            borderBottom: isDark ? '1px solid #1E293B' : '1px solid #E2E8F0',
            paddingTop: 14,
            paddingBottom: 14,
          },
          body: {
            paddingTop: 12,
            paddingBottom: 12,
            borderBottom: isDark ? '1px solid #1E293B' : '1px solid #F1F5F9',
          },
        },
      },
    },
  });
}

export const adminTheme = createAdminTheme('light');
