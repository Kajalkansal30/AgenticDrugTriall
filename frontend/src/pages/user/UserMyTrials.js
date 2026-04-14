import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box, Typography, Paper, Chip, Button, CircularProgress, Grid,
    LinearProgress, Alert,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import ScienceIcon from '@mui/icons-material/Science';
import axios from 'axios';
import { API_BASE_URL, API } from '../../config/api';
import PALETTE from '../../constants/colors';

export default function UserMyTrials() {
    const navigate = useNavigate();
    let user = {};
    try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }
    const [trials, setTrials] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(null);

    useEffect(() => {
        fetchTrials();
        const interval = setInterval(fetchTrials, 15000);
        return () => clearInterval(interval);
    }, []);

    const fetchTrials = async () => {
        try {
            const token = localStorage.getItem('agentictrial_token');
            const resp = await axios.get(
                `${API_BASE_URL}/api/trials?created_by=${encodeURIComponent(user.username || '')}`,
                { headers: { Authorization: `Bearer ${token}` } },
            );
            setTrials(resp.data.trials || []);
            setFetchError(null);
        } catch (err) {
            console.error('Failed to fetch trials:', err);
            if (err?.response?.status === 401 || err?.response?.status === 403) {
                localStorage.removeItem('agentictrial_token');
                localStorage.removeItem('agentictrial_user');
                navigate('/login');
                return;
            }
            setFetchError('Failed to load trials. Please check your connection and try again.');
        }
        setLoading(false);
    };

    const getStatusInfo = (trial) => {
        const completedRaw = (trial.completed_agents || []).filter(a => a !== 'deid_agent');
        const completed = completedRaw.length;
        const phase = (trial.pipeline_phase || trial.phase || 'PHASE_I').toUpperCase().replace(/\s+/g, '_');
        const PHASE_TOTALS = { PHASE_I: 11, PHASE_II: 13, PHASE_III: 14, PHASE_IV: 7 };
        const total = PHASE_TOTALS[phase] || 11;
        const allDone = completed >= total;
        const hasRunning = (trial.running_agents?.length || 0) > 0;
        const isComplete = trial.status === 'complete' || trial.pipeline_status === 'complete' || (allDone && !hasRunning);
        const isRunning = !isComplete && (hasRunning || (trial.pipeline_status === 'running' && !allDone));
        if (isComplete) return { label: 'Complete', color: PALETTE.success, icon: <CheckCircleIcon sx={{ fontSize: 16 }} /> };
        if (isRunning) return { label: 'Processing', color: PALETTE.warning, icon: <AutorenewIcon sx={{ fontSize: 16, animation: 'spin 2s linear infinite', '@keyframes spin': { '0%': { transform: 'rotate(0)' }, '100%': { transform: 'rotate(360deg)' } } }} /> };
        return { label: 'Created', color: PALETTE.info, icon: null };
    };

    if (loading) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
                <CircularProgress sx={{ color: PALETTE.teal }} />
            </Box>
        );
    }

    return (
        <Box sx={{ maxWidth: 960, mx: 'auto' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
                <Box>
                    <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>
                        My Trials
                    </Typography>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, mt: 0.5 }}>
                        {trials.length} trial{trials.length !== 1 ? 's' : ''} uploaded
                    </Typography>
                </Box>
                <Button
                    variant="contained"
                    startIcon={<CloudUploadIcon />}
                    onClick={() => navigate('/user/new')}
                    sx={{
                        bgcolor: PALETTE.teal,
                        '&:hover': { bgcolor: PALETTE.tealLight },
                        textTransform: 'none',
                        fontWeight: 600,
                        borderRadius: 2,
                        px: 3,
                        py: 1.2,
                    }}
                >
                    Upload New Trial
                </Button>
            </Box>

            {fetchError && (
                <Alert severity="error" sx={{ mb: 2 }} action={
                    <Button color="inherit" size="small" onClick={fetchTrials}>Retry</Button>
                }>{fetchError}</Alert>
            )}

            {trials.length === 0 && !fetchError ? (
                <Paper
                    sx={{
                        p: 6, textAlign: 'center', borderRadius: 3,
                        border: `2px dashed ${PALETTE.border}`, bgcolor: '#FAFBFC',
                    }}
                >
                    <ScienceIcon sx={{ fontSize: 56, color: PALETTE.slateMuted, mb: 2 }} />
                    <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy, mb: 1 }}>
                        No trials yet
                    </Typography>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3, maxWidth: 400, mx: 'auto' }}>
                        Upload a clinical trial protocol PDF to get started. Our AI agents will automatically extract FDA form fields, eligibility criteria, and screen patients.
                    </Typography>
                    <Button
                        variant="contained"
                        startIcon={<CloudUploadIcon />}
                        onClick={() => navigate('/user/new')}
                        sx={{
                            bgcolor: PALETTE.teal,
                            '&:hover': { bgcolor: PALETTE.tealLight },
                            textTransform: 'none',
                            fontWeight: 600,
                            borderRadius: 2,
                        }}
                    >
                        Upload Your First Trial
                    </Button>
                </Paper>
            ) : (
                <Grid container spacing={2}>
                    {trials.map((trial) => {
                        const status = getStatusInfo(trial);
                        const completed = (trial.completed_agents || []).filter(a => a !== 'deid_agent').length;
                        const phase = (trial.pipeline_phase || trial.phase || 'PHASE_I').toUpperCase().replace(/\s+/g, '_');
                        const PHASE_TOTALS = { PHASE_I: 11, PHASE_II: 13, PHASE_III: 14, PHASE_IV: 7 };
                        const total = PHASE_TOTALS[phase] || 11;
                        const progress = Math.round((completed / total) * 100);

                        return (
                            <Grid item xs={12} key={trial.trial_id}>
                                <Paper
                                    onClick={() => navigate(`/user/trial/${trial.trial_id}`)}
                                    sx={{
                                        p: 2.5, borderRadius: 2, cursor: 'pointer',
                                        border: `1px solid ${PALETTE.border}`,
                                        transition: 'all 0.15s',
                                        '&:hover': {
                                            borderColor: PALETTE.tealBorder,
                                            boxShadow: '0 2px 12px rgba(13,148,136,0.08)',
                                        },
                                    }}
                                >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
                                        <Box sx={{ flex: 1, minWidth: 0 }}>
                                            <Typography variant="subtitle1" fontWeight={600} noWrap sx={{ color: PALETTE.navy }}>
                                                {trial.protocol_title || trial.trial_id}
                                            </Typography>
                                            <Box sx={{ display: 'flex', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
                                                {trial.phase && (
                                                    <Chip label={trial.phase.replace(/_/g, ' ')} size="small"
                                                        sx={{ fontSize: '0.7rem', height: 22, bgcolor: PALETTE.infoBg, color: PALETTE.info }} />
                                                )}
                                                {trial.drug_name && (
                                                    <Chip label={trial.drug_name} size="small"
                                                        sx={{ fontSize: '0.7rem', height: 22, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                                )}
                                                {trial.indication && (
                                                    <Typography variant="caption" sx={{ color: PALETTE.slate, alignSelf: 'center' }}>
                                                        {trial.indication.length > 60 ? trial.indication.slice(0, 60) + '...' : trial.indication}
                                                    </Typography>
                                                )}
                                            </Box>
                                        </Box>
                                        <Chip
                                            icon={status.icon}
                                            label={status.label}
                                            size="small"
                                            sx={{
                                                bgcolor: status.color + '15',
                                                color: status.color,
                                                fontWeight: 600,
                                                fontSize: '0.75rem',
                                                ml: 2,
                                            }}
                                        />
                                    </Box>

                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                        <LinearProgress
                                            variant="determinate"
                                            value={progress}
                                            sx={{
                                                flex: 1, height: 6, borderRadius: 3,
                                                bgcolor: PALETTE.bgAlt,
                                                '& .MuiLinearProgress-bar': { bgcolor: progress === 100 ? PALETTE.success : PALETTE.teal, borderRadius: 3 },
                                            }}
                                        />
                                        <Typography variant="caption" sx={{ color: PALETTE.slate, whiteSpace: 'nowrap' }}>
                                            {completed}/{total} agents
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: PALETTE.slateMuted }}>
                                            {trial.created_at ? new Date(trial.created_at).toLocaleDateString() : ''}
                                        </Typography>
                                    </Box>
                                </Paper>
                            </Grid>
                        );
                    })}
                </Grid>
            )}
        </Box>
    );
}
