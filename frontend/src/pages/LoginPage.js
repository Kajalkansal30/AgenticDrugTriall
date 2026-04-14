import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Paper, TextField, Button, Typography, Alert, InputAdornment } from '@mui/material';
import ScienceIcon from '@mui/icons-material/Science';
import PersonIcon from '@mui/icons-material/Person';
import LockIcon from '@mui/icons-material/Lock';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PALETTE from '../constants/colors';

export default function LoginPage() {
    const navigate = useNavigate();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    React.useEffect(() => {
        const token = localStorage.getItem('agentictrial_token');
        if (token) {
            let user = {};
            try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }
            const role = user.role;
            if (role === 'ADMIN' || role === 'SYSTEM_ADMIN') navigate('/', { replace: true });
            else navigate('/user', { replace: true });
        }
    }, [navigate]);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const resp = await axios.post(`${API_BASE_URL}${API.login}`, { username, password });
            localStorage.setItem('agentictrial_token', resp.data.token);
            localStorage.setItem('agentictrial_user', JSON.stringify(resp.data.user));
            const role = resp.data.user?.role;
            if (role === 'ADMIN' || role === 'SYSTEM_ADMIN') {
                navigate('/');
            } else {
                navigate('/user');
            }
        } catch (err) {
            setError(err.response?.data?.error || 'Login failed');
        }
        setLoading(false);
    };

    return (
        <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: PALETTE.navy, background: `linear-gradient(135deg, ${PALETTE.navy} 0%, ${PALETTE.navyLight} 50%, #1A3D5C 100%)` }}>
            <Paper sx={{ width: 420, p: 5, borderRadius: 3 }}>
                <Box sx={{ textAlign: 'center', mb: 4 }}>
                    <ScienceIcon sx={{ fontSize: 48, color: PALETTE.teal, mb: 1 }} />
                    <Typography variant="h5" fontWeight={800} color="primary.main">AgenticTrial</Typography>
                    <Typography variant="body2" color="text.secondary" mt={0.5}>
                        AI-Powered Clinical Trial Operating System
                    </Typography>
                </Box>

                {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

                <form onSubmit={handleLogin}>
                    <TextField fullWidth label="Username" value={username} onChange={(e) => setUsername(e.target.value)} sx={{ mb: 2 }}
                        InputProps={{ startAdornment: <InputAdornment position="start"><PersonIcon sx={{ color: PALETTE.slateMuted }} /></InputAdornment> }} />
                    <TextField fullWidth label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} sx={{ mb: 3 }}
                        InputProps={{ startAdornment: <InputAdornment position="start"><LockIcon sx={{ color: PALETTE.slateMuted }} /></InputAdornment> }} />
                    <Button fullWidth variant="contained" type="submit" disabled={loading} size="large"
                        sx={{ bgcolor: PALETTE.teal, py: 1.5, fontSize: '1rem', '&:hover': { bgcolor: '#0F766E' } }}>
                        {loading ? 'Signing in...' : 'Sign In'}
                    </Button>
                </form>

                <Box sx={{ mt: 3, p: 2, bgcolor: PALETTE.bgAlt, borderRadius: 2 }}>
                    <Typography variant="caption" color="text.secondary" display="block" textAlign="center">
                        Compliant with 21 CFR Part 11, ICH-GCP E6(R2), HIPAA
                    </Typography>
                </Box>
            </Paper>
        </Box>
    );
}
