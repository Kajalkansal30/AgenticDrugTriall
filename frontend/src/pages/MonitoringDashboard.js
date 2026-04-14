import React, { useState, useEffect } from 'react';
import { Box, Paper, Typography, Grid, Chip, CircularProgress, IconButton, Tooltip, LinearProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import RefreshIcon from '@mui/icons-material/Refresh';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import WarningIcon from '@mui/icons-material/Warning';
import FeedbackIcon from '@mui/icons-material/Feedback';
import GroupIcon from '@mui/icons-material/Group';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ShieldIcon from '@mui/icons-material/Shield';
import ReplayIcon from '@mui/icons-material/Replay';
import GavelIcon from '@mui/icons-material/Gavel';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

export default function MonitoringDashboard() {
    const navigate = useNavigate();
    const [overview, setOverview] = useState([]);
    const [loading, setLoading] = useState(true);
    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchOverview = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API_BASE_URL}${API.monitoringOverview}`, { headers });
            setOverview(res.data.trials || []);
        } catch (e) {
            console.error(e);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchOverview();
        const interval = setInterval(() => {
            const token = localStorage.getItem('agentictrial_token');
            if (token) {
                axios.get(`${API_BASE_URL}${API.monitoringOverview}`, { headers: { Authorization: `Bearer ${token}` } })
                    .then(res => setOverview(res.data.trials || []))
                    .catch(() => {});
            }
        }, 20000);
        return () => clearInterval(interval);
    }, []);

    const totalTrials = overview.length;
    const activeTrials = overview.filter(t => t.status === 'running' || t.completed_agents > 0).length;
    const totalFeedback = overview.reduce((s, t) => s + (t.feedback_count || 0), 0);
    const pendingGates = overview.reduce((s, t) => s + (t.pending_gates || 0), 0);
    const totalReruns = overview.reduce((s, t) => s + (t.total_reruns || 0), 0);
    const totalResolved = overview.reduce((s, t) => s + (t.approved_gates || 0) + (t.rejected_gates || 0), 0);

    return (
        <PageShell
            title="Monitoring Dashboard"
            subtitle="Enrollment metrics, pipeline health, and agent feedback overview"
            actions={<Tooltip title="Refresh"><IconButton onClick={fetchOverview} size="small"><RefreshIcon /></IconButton></Tooltip>}
        >
            {/* Summary Metrics */}
            <Grid container spacing={2} sx={{ mb: 3 }}>
                {[
                    { icon: <GroupIcon />, label: 'Total Trials', value: totalTrials, color: PALETTE.info },
                    { icon: <SmartToyIcon />, label: 'Active Pipelines', value: activeTrials, color: PALETTE.teal },
                    { icon: <WarningIcon />, label: 'Pending Gates', value: pendingGates, color: '#ED6C02' },
                    { icon: <GavelIcon />, label: 'Resolved Gates', value: totalResolved, color: PALETTE.success || '#2E7D32' },
                    { icon: <ReplayIcon />, label: 'Agent Reruns', value: totalReruns, color: PALETTE.gate },
                    { icon: <FeedbackIcon />, label: 'Feedback Events', value: totalFeedback, color: '#9C27B0' },
                ].map((metric) => (
                    <Grid item xs={12} sm={6} md={2} key={metric.label}>
                        <Paper sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Box sx={{ width: 44, height: 44, borderRadius: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: `${metric.color}15`, color: metric.color }}>
                                {metric.icon}
                            </Box>
                            <Box>
                                <Typography variant="h4" fontWeight={800}>{metric.value}</Typography>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>{metric.label}</Typography>
                            </Box>
                        </Paper>
                    </Grid>
                ))}
            </Grid>

            {/* Trial Pipeline Table */}
            <Paper sx={{ overflow: 'hidden' }}>
                <Box sx={{ px: 2.5, py: 1.5, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                    <Typography variant="subtitle2" fontWeight={700}>
                        <ExplainableLabel term="TrialStateManager">Pipeline Status by Trial</ExplainableLabel>
                    </Typography>
                </Box>
                {loading ? (
                    <Box sx={{ textAlign: 'center', py: 6 }}><CircularProgress size={24} /></Box>
                ) : overview.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 6 }}>
                        <MonitorHeartIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                        <Typography variant="body2" color="text.secondary">No active trials to monitor.</Typography>
                    </Box>
                ) : (
                    <TableContainer>
                        <Table>
                            <TableHead>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Trial</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Phase</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Status</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Pipeline Progress</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Gates</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Reruns</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Created By</TableCell>
                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}></TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {overview.map((trial, i) => {
                                    const progress = Math.round((trial.completed_agents / trial.total_agents_in_pipeline) * 100);
                                    return (
                                        <TableRow key={i} hover sx={{ cursor: 'pointer' }}
                                            onClick={() => navigate(`/trial/${trial.trial_id}`)}>
                                            <TableCell>
                                                <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8125rem' }}>
                                                    {trial.trial_name || trial.trial_id}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">{trial.trial_id}</Typography>
                                            </TableCell>
                                            <TableCell>
                                                <Chip label={trial.phase?.replace('_', ' ') || 'N/A'} size="small" sx={{ fontSize: '0.65rem', height: 20 }} />
                                            </TableCell>
                                            <TableCell>
                                                <Chip label={trial.status || 'unknown'} size="small"
                                                    sx={{
                                                        fontSize: '0.65rem', height: 20, fontWeight: 700,
                                                        bgcolor: trial.status === 'complete' ? PALETTE.successBg : PALETTE.infoBg,
                                                        color: trial.status === 'complete' ? PALETTE.success : PALETTE.info,
                                                    }} />
                                            </TableCell>
                                            <TableCell sx={{ minWidth: 150 }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <LinearProgress variant="determinate" value={progress}
                                                        sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: 'rgba(13,148,136,0.1)', '& .MuiLinearProgress-bar': { bgcolor: PALETTE.teal, borderRadius: 3 } }} />
                                                    <Typography variant="caption" fontWeight={700} sx={{ minWidth: 40 }}>
                                                        {trial.completed_agents}/{trial.total_agents_in_pipeline}
                                                    </Typography>
                                                </Box>
                                            </TableCell>
                                            <TableCell>
                                                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                                                    {trial.pending_gates > 0 && (
                                                        <Chip label={`${trial.pending_gates} pending`} size="small" sx={{ bgcolor: '#FFF4E5', color: '#ED6C02', fontWeight: 700, fontSize: '0.6rem', height: 18 }} />
                                                    )}
                                                    {trial.approved_gates > 0 && (
                                                        <Chip label={`${trial.approved_gates} approved`} size="small" sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700, fontSize: '0.6rem', height: 18 }} />
                                                    )}
                                                    {trial.rejected_gates > 0 && (
                                                        <Chip label={`${trial.rejected_gates} rejected`} size="small" sx={{ bgcolor: '#FDEDED', color: '#D32F2F', fontWeight: 700, fontSize: '0.6rem', height: 18 }} />
                                                    )}
                                                    {(trial.total_gates || 0) === 0 && (
                                                        <Typography variant="caption" color="text.secondary">—</Typography>
                                                    )}
                                                </Box>
                                            </TableCell>
                                            <TableCell>
                                                {trial.total_reruns > 0 ? (
                                                    <Chip label={trial.total_reruns} size="small" icon={<ReplayIcon sx={{ fontSize: 12 }} />}
                                                        sx={{ fontWeight: 700, fontSize: '0.65rem', height: 20 }} />
                                                ) : (
                                                    <Typography variant="caption" color="text.secondary">—</Typography>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>
                                                    {trial.created_by || '—'}
                                                </Typography>
                                            </TableCell>
                                            <TableCell>
                                                <Tooltip title="View trial detail">
                                                    <IconButton size="small" onClick={(e) => { e.stopPropagation(); navigate(`/trial/${trial.trial_id}`); }}>
                                                        <OpenInNewIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                                    </IconButton>
                                                </Tooltip>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </Paper>
        </PageShell>
    );
}
