import React, { useState } from 'react';
import { Paper, Box, Typography, Button, Chip, TextField, Divider } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import GppGoodIcon from '@mui/icons-material/GppGood';
import BlockIcon from '@mui/icons-material/Block';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ExplainableLabel from './ExplainableLabel';
import PALETTE from '../constants/colors';

export default function ApprovalGateCard({ gate, onResolve }) {
    const navigate = useNavigate();
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(false);

    const handleResolve = async (approved) => {
        setLoading(true);
        try {
            await onResolve({ gate_id: gate.id, approved, resolved_by: 'user', note });
        } finally {
            setLoading(false);
        }
    };

    const trialId = gate.trial?.trial_id || gate.trial_id;

    return (
        <Paper sx={{ overflow: 'hidden', border: `2px solid ${PALETTE.gateBorder}`, bgcolor: PALETTE.gateBg }}>
            <Box sx={{ px: 2, py: 1.5, bgcolor: PALETTE.gate, display: 'flex', alignItems: 'center', gap: 1 }}>
                <ExplainableLabel term="Approval Gate" variant="subtitle2" sx={{ color: '#fff', fontWeight: 700 }}>
                    Approval Required
                </ExplainableLabel>
                <Box sx={{ flex: 1 }} />
                <Chip label={gate.required_role?.replace(/_/g, ' ')} size="small" sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 600 }} />
            </Box>
            <Box sx={{ p: 2 }}>
                {trialId && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                        <Chip label={trialId} size="small"
                            sx={{ bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 700, fontSize: '0.7rem' }} />
                        <Button size="small" startIcon={<OpenInNewIcon sx={{ fontSize: 12 }} />}
                            onClick={() => navigate(`/trial/${trialId}`)}
                            sx={{ color: PALETTE.teal, textTransform: 'none', fontSize: '0.7rem', minWidth: 0, p: '2px 6px' }}>
                            View Trial
                        </Button>
                    </Box>
                )}

                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
                    {(gate.agent_name || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    {gate.reasoning?.substring(0, 200) || 'Agent requires your review before proceeding.'}
                </Typography>

                {gate.confidence != null && (
                    <Chip label={`Confidence: ${(gate.confidence * 100).toFixed(0)}%`} size="small"
                        sx={{ mb: 1.5, bgcolor: gate.confidence >= 0.8 ? PALETTE.successBg : PALETTE.warningBg, color: gate.confidence >= 0.8 ? PALETTE.success : PALETTE.warning, fontWeight: 600 }} />
                )}

                <Divider sx={{ my: 1.5 }} />

                <TextField
                    fullWidth size="small" multiline rows={2} placeholder="Add review note (optional)..."
                    value={note} onChange={(e) => setNote(e.target.value)}
                    sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { fontSize: '0.875rem' } }}
                />

                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Button
                        variant="contained" startIcon={<GppGoodIcon />} onClick={() => handleResolve(true)} disabled={loading} fullWidth
                        sx={{ bgcolor: PALETTE.success, '&:hover': { bgcolor: '#047857' } }}
                    >
                        Approve
                    </Button>
                    <Button
                        variant="outlined" startIcon={<BlockIcon />} onClick={() => handleResolve(false)} disabled={loading} fullWidth
                        sx={{ borderColor: PALETTE.error, color: PALETTE.error }}
                    >
                        Reject
                    </Button>
                </Box>
            </Box>
        </Paper>
    );
}
