import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, Button, Paper } from '@mui/material';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import PALETTE from '../constants/colors';

export default function NotFound() {
    const navigate = useNavigate();
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 400 }}>
            <Paper sx={{ p: 5, maxWidth: 420, textAlign: 'center', borderRadius: 3, border: `1px solid ${PALETTE.border}` }} elevation={0}>
                <SearchOffIcon sx={{ fontSize: 56, color: PALETTE.slateMuted, mb: 2 }} />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1 }}>
                    Page not found
                </Typography>
                <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                    The page you are looking for does not exist or has been moved.
                </Typography>
                <Button variant="contained" onClick={() => navigate(-1)}
                    sx={{ bgcolor: PALETTE.teal, '&:hover': { bgcolor: PALETTE.tealLight }, textTransform: 'none', fontWeight: 600 }}>
                    Go Back
                </Button>
            </Paper>
        </Box>
    );
}
