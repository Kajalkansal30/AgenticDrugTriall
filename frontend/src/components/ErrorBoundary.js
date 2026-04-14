import React from 'react';
import { Box, Typography, Button, Paper } from '@mui/material';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';

export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error('ErrorBoundary caught:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#F8FAFC' }}>
                    <Paper sx={{ p: 5, maxWidth: 480, textAlign: 'center', borderRadius: 3 }}>
                        <ErrorOutlineIcon sx={{ fontSize: 56, color: '#E11D48', mb: 2 }} />
                        <Typography variant="h5" fontWeight={700} sx={{ color: '#0F2B46', mb: 1 }}>
                            Something went wrong
                        </Typography>
                        <Typography variant="body2" sx={{ color: '#64748B', mb: 3 }}>
                            An unexpected error occurred. Please refresh the page or go back to the home screen.
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                            <Button variant="contained" onClick={() => window.location.reload()}
                                sx={{ bgcolor: '#0D9488', '&:hover': { bgcolor: '#14B8A6' }, textTransform: 'none', fontWeight: 600 }}>
                                Refresh Page
                            </Button>
                            <Button variant="outlined" onClick={() => { window.location.href = '/agentictrial/user'; }}
                                sx={{ textTransform: 'none', fontWeight: 600 }}>
                                Go Home
                            </Button>
                        </Box>
                    </Paper>
                </Box>
            );
        }
        return this.props.children;
    }
}
