import React, { useState } from 'react';
import {
    Dialog, DialogTitle, DialogContent, DialogActions,
    Button, TextField, FormControlLabel, Checkbox, Typography,
    Box, Alert, Select, MenuItem, FormControl, InputLabel,
    CircularProgress,
} from '@mui/material';
import DrawIcon from '@mui/icons-material/Draw';
import GppGoodIcon from '@mui/icons-material/GppGood';
import PALETTE from '../constants/colors';

const SIGNER_ROLES = [
    'Sponsor Representative',
    'Principal Investigator',
    'Clinical Research Associate (CRA)',
    'Regulatory Affairs Manager',
    'Medical Monitor',
    'Quality Assurance',
];

export default function SignatureModal({ open, onClose, onSubmit, trialId, hasPendingGates, pendingGateAgents = [] }) {
    const [name, setName] = useState('');
    const [role, setRole] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async () => {
        if (!name.trim()) { setError('Full legal name is required'); return; }
        if (!role) { setError('Role is required'); return; }
        if (!agreed) { setError('You must agree to the attestation'); return; }
        setError('');
        setLoading(true);
        try {
            await onSubmit({
                signer_name: name.trim(),
                signer_role: role,
                attestation_agreed: agreed,
            });
            setName('');
            setRole('');
            setAgreed(false);
            onClose();
        } catch (e) {
            setError(e.response?.data?.error || e.message || 'Signing failed');
        } finally {
            setLoading(false);
        }
    };

    const handleClose = () => {
        setError('');
        setName('');
        setRole('');
        setAgreed(false);
        onClose();
    };

    return (
        <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth
            PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
            <DialogTitle sx={{
                bgcolor: PALETTE.teal, color: '#fff', display: 'flex',
                alignItems: 'center', gap: 1, py: 2,
            }}>
                <DrawIcon sx={{ fontSize: 22 }} />
                <Box>
                    <Typography variant="h6" fontWeight={700}>Electronic Signature</Typography>
                    <Typography variant="caption" sx={{ opacity: 0.85 }}>
                        FDA Forms — {trialId}
                    </Typography>
                </Box>
            </DialogTitle>

            <DialogContent sx={{ pt: 3 }}>
                {hasPendingGates && (
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        <strong>{pendingGateAgents.length || 'Some'} approval gate(s) still pending.</strong> All gates must be resolved before signing.
                        {pendingGateAgents.length > 0 && (
                            <Box sx={{ mt: 0.5, fontSize: '0.8rem' }}>
                                Pending: {pendingGateAgents.map(a => a.replace(/_/g, ' ')).join(', ')}
                            </Box>
                        )}
                    </Alert>
                )}

                {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

                <TextField
                    label="Full Legal Name"
                    fullWidth
                    value={name}
                    onChange={e => setName(e.target.value)}
                    sx={{ mb: 2.5 }}
                    placeholder="Enter your full legal name as it appears on official documents"
                    autoFocus
                    disabled={hasPendingGates}
                />

                <FormControl fullWidth sx={{ mb: 2.5 }}>
                    <InputLabel>Signer Role</InputLabel>
                    <Select value={role} label="Signer Role" onChange={e => setRole(e.target.value)} disabled={hasPendingGates}>
                        {SIGNER_ROLES.map(r => <MenuItem key={r} value={r}>{r}</MenuItem>)}
                    </Select>
                </FormControl>

                <Box sx={{
                    p: 2, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.02)',
                    border: `1px solid ${PALETTE.borderLight}`, mb: 2,
                }}>
                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem', lineHeight: 1.6 }}>
                        By signing below, I certify that I have reviewed the FDA Form 1571 (IND Application)
                        and Form 1572 (Statement of Investigator) filled by the AI agent for this trial.
                        I confirm that the extracted information is accurate and complete to the best of my knowledge.
                        I understand that this electronic signature has the same legal effect as a handwritten signature
                        in compliance with 21 CFR Part 11.
                    </Typography>
                </Box>

                <FormControlLabel
                    control={
                        <Checkbox
                            checked={agreed}
                            onChange={e => setAgreed(e.target.checked)}
                            disabled={hasPendingGates}
                            sx={{ color: PALETTE.teal, '&.Mui-checked': { color: PALETTE.teal } }}
                        />
                    }
                    label={
                        <Typography variant="body2" fontWeight={600}>
                            I agree to the above attestation and authorize this electronic signature
                        </Typography>
                    }
                />
            </DialogContent>

            <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
                <Button onClick={handleClose} disabled={loading} sx={{ color: 'text.secondary' }}>
                    Cancel
                </Button>
                <Button
                    variant="contained"
                    startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <GppGoodIcon />}
                    onClick={handleSubmit}
                    disabled={loading || hasPendingGates || !name.trim() || !role || !agreed}
                    sx={{
                        bgcolor: PALETTE.teal, px: 3,
                        '&:hover': { bgcolor: '#0f766e' },
                        '&.Mui-disabled': { bgcolor: 'rgba(0,0,0,0.12)' },
                    }}
                >
                    {loading ? 'Signing...' : 'Sign Forms'}
                </Button>
            </DialogActions>
        </Dialog>
    );
}
