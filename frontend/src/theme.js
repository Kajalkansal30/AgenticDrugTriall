import { createTheme } from '@mui/material/styles';

const theme = createTheme({
    palette: {
        primary: { main: '#0F2B46', dark: '#0A1F33', light: '#1A3D5C' },
        secondary: { main: '#0D9488', dark: '#0F766E', light: '#14B8A6' },
        success: { main: '#059669', light: '#ECFDF5', dark: '#047857' },
        warning: { main: '#D97706', light: '#FFFBEB', dark: '#B45309' },
        error: { main: '#E11D48', light: '#FFF1F2', dark: '#BE123C' },
        info: { main: '#0284C7', light: '#F0F9FF', dark: '#0369A1' },
        background: { default: '#F8FAFC', paper: '#FFFFFF' },
        text: { primary: '#0F2B46', secondary: '#64748B' },
        divider: '#E2E8F0',
    },
    typography: {
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        h4: { fontWeight: 700, letterSpacing: '-0.02em' },
        h5: { fontWeight: 700, letterSpacing: '-0.01em' },
        h6: { fontWeight: 600 },
        subtitle1: { fontWeight: 500 },
        subtitle2: { fontWeight: 600, fontSize: '0.8125rem' },
        button: { textTransform: 'none', fontWeight: 600 },
        caption: { color: '#64748B' },
    },
    shape: { borderRadius: 8 },
    components: {
        MuiCssBaseline: { styleOverrides: { body: { backgroundColor: '#F8FAFC' } } },
        MuiPaper: {
            defaultProps: { elevation: 0 },
            styleOverrides: { root: { borderRadius: 12, border: '1px solid #E2E8F0' } },
        },
        MuiButton: {
            styleOverrides: {
                root: { borderRadius: 8, textTransform: 'none', fontWeight: 600, boxShadow: 'none', '&:hover': { boxShadow: 'none' } },
                contained: { '&:hover': { boxShadow: '0 1px 3px rgba(0,0,0,0.12)' } },
            },
        },
        MuiChip: { styleOverrides: { root: { borderRadius: 6, fontWeight: 600 } } },
        MuiTooltip: {
            styleOverrides: {
                tooltip: {
                    fontSize: '0.8rem', fontWeight: 400, borderRadius: 8,
                    backgroundColor: '#0F2B46', padding: '10px 14px', maxWidth: 340,
                    lineHeight: 1.5, boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                },
                arrow: { color: '#0F2B46' },
            },
            defaultProps: { arrow: true },
        },
        MuiDrawer: { styleOverrides: { paper: { borderRight: 'none', boxShadow: '2px 0 12px rgba(0,0,0,0.05)' } } },
        MuiTableHead: {
            styleOverrides: {
                root: { '& .MuiTableCell-head': { fontWeight: 700, backgroundColor: '#F8FAFC', color: '#1A3D5C', fontSize: '0.8125rem', borderBottom: '2px solid #E2E8F0' } },
            },
        },
        MuiLinearProgress: {
            styleOverrides: {
                root: { borderRadius: 4, backgroundColor: '#E2E8F0' },
                bar: { borderRadius: 4 },
            },
        },
    },
});

export default theme;
