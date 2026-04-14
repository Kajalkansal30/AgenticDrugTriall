import React, { useState, useEffect } from 'react';
import { Box, Grid, Typography, Paper, Chip, Button, LinearProgress, Tooltip } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SpeedIcon from '@mui/icons-material/Speed';
import ScienceIcon from '@mui/icons-material/Science';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ShieldIcon from '@mui/icons-material/Shield';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import KPIDashboardCard from '../components/KPIDashboardCard';
import ExplainableLabel from '../components/ExplainableLabel';
import useSSE from '../hooks/useSSE';
import PALETTE from '../constants/colors';

const PHASE_PIPELINES = {
    PHASE_I: [
        ['fda_extractor'], ['protocol_designer'], ['insilico_agent', 'site_selector'],
        ['patient_matcher'], ['safety_monitor'], ['enrollment_agent'],
        ['recruitment_agent'], ['data_quality_agent'], ['regulatory_agent'], ['analytics_agent'],
    ],
    PHASE_II: [
        ['fda_extractor'], ['protocol_designer'], ['insilico_agent', 'site_selector'],
        ['patient_matcher'], ['safety_monitor'], ['enrollment_agent'],
        ['recruitment_agent'], ['data_quality_agent'], ['dsmb_agent'],
        ['regulatory_agent'], ['tmf_agent'], ['analytics_agent'],
    ],
    PHASE_III: [
        ['fda_extractor'], ['protocol_designer'], ['insilico_agent', 'site_selector'],
        ['patient_matcher'], ['safety_monitor'], ['enrollment_agent'],
        ['recruitment_agent'], ['data_quality_agent'], ['dsmb_agent'],
        ['regulatory_agent'], ['tmf_agent'], ['postmarket_agent'], ['analytics_agent'],
    ],
    PHASE_IV: [
        ['fda_extractor'], ['protocol_designer'], ['insilico_agent'],
        ['postmarket_agent'], ['safety_monitor'], ['recruitment_agent'], ['analytics_agent'],
    ],
};

function getAgentTotal(phase) {
    if (!phase) return 10;
    const key = phase.replace(/\s+/g, '_').toUpperCase();
    const pipeline = PHASE_PIPELINES[key];
    if (!pipeline) return 10;
    return pipeline.flat().length;
}

export default function AgentOSDashboard() {
    const navigate = useNavigate();
    const { events, connected } = useSSE();
    const [agents, setAgents] = useState([]);
    const [gates, setGates] = useState([]);
    const [trials, setTrials] = useState([]);

    const fetchDashboard = () => {
        const token = localStorage.getItem('agentictrial_token');
        const headers = { Authorization: `Bearer ${token}` };
        axios.get(`${API_BASE_URL}${API.agentCatalog}`, { headers }).then((r) => setAgents(r.data.agents || [])).catch(() => {});
        axios.get(`${API_BASE_URL}${API.gatesPending}`, { headers }).then((r) => setGates(r.data.gates || [])).catch(() => {});
        axios.get(`${API_BASE_URL}${API.trials}`, { headers }).then((r) => setTrials(r.data.trials || [])).catch(() => {});
    };

    useEffect(() => {
        fetchDashboard();
        const interval = setInterval(fetchDashboard, 15000);
        return () => clearInterval(interval);
    }, []);

    const latestTrials = trials.slice(0, 4);
    const activeTrials = trials.filter((t) => (t.pipeline_status === 'running' || t.status === 'running') || (t.status === 'created' && (t.completed_agents?.length || 0) > 0));

    return (
        <PageShell
            title="Agent Operating System"
            subtitle="Real-time autonomous agent pipeline for clinical trial management"
            actions={
                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Chip icon={<Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: connected ? '#22C55E' : '#EF4444' }} />}
                        label={connected ? 'Live' : 'Connecting...'} variant="outlined" size="small" sx={{ fontWeight: 600 }} />
                    <Button size="small" variant="contained" startIcon={<PlayArrowIcon />} onClick={() => navigate('/pipeline')}
                        sx={{ bgcolor: PALETTE.teal, textTransform: 'none', '&:hover': { bgcolor: '#0F766E' } }}>
                        New Trial
                    </Button>
                </Box>
            }
        >
            <Grid container spacing={2.5} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={6} md={3}>
                    <KPIDashboardCard title="Active Agents" value={agents.length} glossaryTerm="Orchestrator" icon={<SmartToyIcon />} trend="up" trendLabel="All operational" />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <KPIDashboardCard title="Active Trials" value={activeTrials.length} glossaryTerm="Clinical Trial" icon={<ScienceIcon />}
                        trend={activeTrials.length > 0 ? 'up' : 'neutral'} trendLabel={activeTrials.length > 0 ? 'Processing' : 'No active trials'} />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <KPIDashboardCard title="Pending Gates" value={gates.length} glossaryTerm="Approval Gate" icon={<FactCheckIcon />}
                        trend={gates.length > 0 ? 'down' : 'up'} trendLabel={gates.length > 0 ? 'Action needed' : 'All clear'}
                        onClick={() => navigate('/approvals')} />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                    <KPIDashboardCard title="Completed Trials" value={trials.filter(t => t.pipeline_status === 'complete').length} glossaryTerm="Clinical Trial" icon={<SpeedIcon />}
                        trend="up" trendLabel={`${trials.length} total`} />
                </Grid>
            </Grid>

            {/* Trials List with Progress */}
            <Paper sx={{ p: 2.5, mb: 3 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                    <Typography variant="subtitle2" fontWeight={700}>
                        <ExplainableLabel term="Orchestrator">All Trials</ExplainableLabel>
                    </Typography>
                    {trials.length === 0 && (
                        <Button size="small" onClick={() => navigate('/pipeline')} sx={{ color: PALETTE.teal, textTransform: 'none' }}>
                            Upload first protocol PDF
                        </Button>
                    )}
                </Box>

                {trials.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                        <ScienceIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                        <Typography variant="body1" color="text.secondary" fontWeight={600}>
                            No trials yet
                        </Typography>
                        <Typography variant="body2" color="text.secondary" mt={0.5}>
                            Go to <strong>Start New Trial</strong> to upload a protocol PDF.
                        </Typography>
                        <Button variant="contained" startIcon={<PlayArrowIcon />} onClick={() => navigate('/pipeline')}
                            sx={{ mt: 2, bgcolor: PALETTE.teal, textTransform: 'none', '&:hover': { bgcolor: '#0F766E' } }}>
                            Start New Trial
                        </Button>
                    </Box>
                ) : (
                    latestTrials.map((trial) => {
                        const totalAgents = getAgentTotal(trial.phase);
                        const done = (trial.completed_agents || []).filter(a => a !== 'deid_agent').length;
                        const progress = Math.min(100, Math.round((done / totalAgents) * 100));
                        const isActive = trial.status === 'running' || (trial.status === 'created' && done > 0);

                        return (
                            <Box key={trial.id} sx={{
                                display: 'flex', alignItems: 'center', gap: 2, py: 1.5,
                                borderBottom: `1px solid ${PALETTE.borderLight}`,
                                cursor: 'pointer', borderRadius: 1,
                                '&:hover': { bgcolor: 'rgba(13,148,136,0.03)' },
                            }}
                                onClick={() => navigate(`/trial/${trial.trial_id}`)}
                            >
                                <ScienceIcon sx={{ color: isActive ? PALETTE.teal : PALETTE.success, fontSize: 22 }} />
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                        <Typography variant="body2" fontWeight={700} noWrap>
                                            {trial.protocol_title || trial.trial_id}
                                        </Typography>
                                        <Chip label={(trial.phase || '').replace('_', ' ')} size="small"
                                            sx={{ fontSize: '0.65rem', fontWeight: 600, height: 18,
                                                bgcolor: PALETTE.tealBg, color: PALETTE.teal }} />
                                        <Tooltip title="HIPAA de-identification applied to all patient data">
                                            <ShieldIcon sx={{ fontSize: 14, color: '#2E7D32', ml: 0.5 }} />
                                        </Tooltip>
                                    </Box>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <LinearProgress variant="determinate" value={progress}
                                            sx={{ flex: 1, height: 6, borderRadius: 3,
                                                bgcolor: PALETTE.borderLight,
                                                '& .MuiLinearProgress-bar': { bgcolor: progress === 100 ? PALETTE.success : PALETTE.teal, borderRadius: 3 },
                                            }} />
                                        <Typography variant="caption" color="text.secondary" sx={{ minWidth: 40 }}>
                                            {done}/{totalAgents}
                                        </Typography>
                                    </Box>
                                    <Typography variant="caption" color="text.secondary">
                                        {trial.drug_name ? `${trial.drug_name} · ` : ''}
                                        {trial.indication || 'Auto-extracting...'} · {trial.pipeline_status || trial.status}
                                    </Typography>
                                </Box>
                                <Chip label={trial.pipeline_status || trial.status} size="small"
                                    sx={{
                                        bgcolor: trial.pipeline_status === 'complete' ? PALETTE.successBg
                                            : isActive ? PALETTE.tealBg : PALETTE.infoBg,
                                        color: trial.pipeline_status === 'complete' ? PALETTE.success
                                            : isActive ? PALETTE.teal : PALETTE.info,
                                        fontWeight: 700, fontSize: '0.7rem',
                                    }} />
                                <Button size="small" startIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />}
                                    onClick={(e) => { e.stopPropagation(); navigate(`/trial/${trial.trial_id}`); }}
                                    sx={{ color: PALETTE.teal, textTransform: 'none', fontSize: '0.75rem', minWidth: 0 }}>
                                    Details
                                </Button>
                            </Box>
                        );
                    })
                )}
            </Paper>

            <Paper sx={{ p: 2, mb: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <SmartToyIcon sx={{ fontSize: 18, color: PALETTE.teal }} />
                        <Typography variant="subtitle2" fontWeight={700}>Agent Fleet</Typography>
                        <Chip label={`${agents.length} agents`} size="small"
                            sx={{ bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 600, fontSize: '0.65rem', height: 18 }} />
                        <Chip icon={<ShieldIcon sx={{ fontSize: 12 }} />} label="HIPAA Compliant" size="small"
                            sx={{ bgcolor: '#E8F5E9', color: '#2E7D32', fontWeight: 600, fontSize: '0.65rem', height: 18 }} />
                    </Box>
                    <Chip
                        icon={<Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: connected ? '#22C55E' : '#94A3B8' }} />}
                        label={connected ? 'All Online' : 'Connecting...'} size="small" variant="outlined"
                        sx={{ fontWeight: 600, fontSize: '0.65rem', height: 20, borderColor: connected ? PALETTE.teal : '#94A3B8', color: connected ? PALETTE.teal : '#94A3B8' }}
                    />
                </Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                    {agents.map((agent) => {
                        const isDeId = agent.name === 'deid_agent';
                        const safetyColor = agent.safety_level === 'high' ? PALETTE.error
                            : agent.safety_level === 'medium' ? PALETTE.warning : PALETTE.success;
                        const safetyBg = agent.safety_level === 'high' ? PALETTE.errorBg
                            : agent.safety_level === 'medium' ? PALETTE.warningBg : PALETTE.successBg;
                        return (
                            <Tooltip key={agent.name} title={`${agent.name.replace(/_/g, ' ')} · Safety: ${agent.safety_level} · Type: ${agent.type}`} arrow>
                                <Box sx={{
                                    display: 'flex', alignItems: 'center', gap: 0.5,
                                    px: 1, py: 0.4, borderRadius: 1,
                                    bgcolor: safetyBg, border: `1px solid ${safetyColor}22`,
                                    cursor: 'default', transition: '0.15s',
                                    '&:hover': { boxShadow: `0 0 0 1px ${safetyColor}44`, transform: 'translateY(-1px)' },
                                }}>
                                    {isDeId
                                        ? <ShieldIcon sx={{ fontSize: 13, color: '#2E7D32' }} />
                                        : <SmartToyIcon sx={{ fontSize: 13, color: agent.type === 'continuous' ? PALETTE.teal : PALETTE.agent }} />
                                    }
                                    <Typography variant="caption" fontWeight={600} sx={{ fontSize: '0.65rem', color: '#334155', lineHeight: 1 }}>
                                        {agent.name.replace(/_/g, ' ')}
                                    </Typography>
                                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: safetyColor, flexShrink: 0 }} />
                                </Box>
                            </Tooltip>
                        );
                    })}
                </Box>
            </Paper>
        </PageShell>
    );
}
