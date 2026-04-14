import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    IconButton, Tooltip, LinearProgress, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import AssessmentIcon from '@mui/icons-material/Assessment';
import GroupsIcon from '@mui/icons-material/Groups';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import SecurityIcon from '@mui/icons-material/Security';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function DSMBPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [data, setData] = useState(null);
    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchTrials = async () => {
        try {
            const res = await axios.get(`${API_BASE_URL}${API.trials}`, { headers });
            const list = res.data.trials || [];
            setTrials(list);
            if (list.length > 0 && !selectedTrial) setSelectedTrial(list.find(t => t.pipeline_status === 'complete') || list[0]);
        } catch (e) { console.error(e); }
    };

    const fetchData = async (trialId) => {
        try {
            const [trialRes, stateRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
            ]);
            const outputs = trialRes?.data?.pipeline_state?.agent_outputs || stateRes?.data?.agent_outputs || {};
            const raw = outputs.dsmb_agent || {};
            const result = raw.result?.result || raw.result || raw;
            setData(result.status ? result : null);
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const interim = data?.interim_summary || {};

    return (
        <PageShell
            title="DSMB"
            subtitle="Data Safety Monitoring Board — interim analysis, safety signals, and efficacy assessments"
            actions={<Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>}
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2.5, minWidth: 360 }}>
                    <InputLabel>Select Trial</InputLabel>
                    <Select value={selectedTrial?.trial_id || ''} label="Select Trial"
                        onChange={(e) => setSelectedTrial(trials.find(t => t.trial_id === e.target.value) || null)}>
                        {trials.map((t) => (<MenuItem key={t.id} value={t.trial_id}>{t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}</MenuItem>))}
                    </Select>
                </FormControl>
            )}

            {!data ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <AssessmentIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No DSMB data available</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Data appears after the DSMB agent runs an interim analysis.</Typography>
                </Paper>
            ) : data.status === 'awaiting_data' ? (
                <Paper sx={{ p: 3 }}>
                    <Alert severity="info" sx={{ mb: 2 }}>{data.message || 'Awaiting sufficient data for interim analysis.'}</Alert>
                    {(data.required_data || []).length > 0 && (
                        <Box sx={{ mt: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} color="text.secondary" sx={{ mb: 1 }}>REQUIRED DATA FOR ANALYSIS</Typography>
                            {data.required_data.map((rd, i) => (
                                <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
                                    <Chip label={i + 1} size="small" sx={{ minWidth: 24, height: 20, fontSize: '0.65rem', fontWeight: 700, bgcolor: PALETTE.warningBg, color: PALETTE.warning }} />
                                    <Typography variant="body2">{rd}</Typography>
                                </Box>
                            ))}
                        </Box>
                    )}
                    {data.expected_trigger && (
                        <Box sx={{ mt: 2, p: 1.5, bgcolor: PALETTE.bgAlt, borderRadius: 1 }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">EXPECTED TRIGGER</Typography>
                            <Typography variant="body2" sx={{ mt: 0.3 }}>{data.expected_trigger}</Typography>
                        </Box>
                    )}
                </Paper>
            ) : (
                <Grid container spacing={2.5}>
                    {/* Enrollment & SAEs KPIs */}
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5 }}>
                            <Grid container spacing={2}>
                                {[
                                    { label: 'Enrollment Status', value: interim.enrollment_status, icon: <GroupsIcon />, color: PALETTE.teal },
                                    { label: 'Total SAEs', value: interim.sae_count ?? interim.total_saes ?? 'N/A', icon: <WarningAmberIcon />, color: PALETTE.error },
                                    { label: 'Futility Assessment', value: interim.futility_assessment, icon: <TrendingUpIcon />, color: PALETTE.warning },
                                    { label: 'Efficacy Assessment', value: interim.efficacy_assessment, icon: <SecurityIcon />, color: PALETTE.success },
                                ].filter(k => k.value != null).map((kpi, i) => (
                                    <Grid item xs={6} md={3} key={i}>
                                        <Box sx={{ textAlign: 'center', p: 1.5, borderRadius: 2, bgcolor: PALETTE.bgAlt }}>
                                            <Box sx={{ color: kpi.color, mb: 0.5 }}>{kpi.icon}</Box>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>{kpi.label}</Typography>
                                            <Typography variant="body1" fontWeight={700} sx={{ mt: 0.5, wordBreak: 'break-word' }}>
                                                {typeof kpi.value === 'object' ? JSON.stringify(kpi.value) : String(kpi.value)}
                                            </Typography>
                                        </Box>
                                    </Grid>
                                ))}
                            </Grid>
                        </Paper>
                    </Grid>

                    {/* Safety Summary */}
                    {interim.safety_summary && (
                        <Grid item xs={12} md={6}>
                            <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.errorBorder}` }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <WarningAmberIcon sx={{ color: PALETTE.error, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Safety Summary</Typography>
                                </Box>
                                {typeof interim.safety_summary === 'string' ? (
                                    <Typography variant="body2" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{interim.safety_summary}</Typography>
                                ) : (
                                    Object.entries(interim.safety_summary).map(([k, v], i) => (
                                        <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.8, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                            <Typography variant="body2" color="text.secondary" fontWeight={600}>{k.replace(/_/g, ' ')}</Typography>
                                            <Typography variant="body2" fontWeight={700}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</Typography>
                                        </Box>
                                    ))
                                )}
                            </Paper>
                        </Grid>
                    )}

                    {/* Efficacy Signals */}
                    {interim.efficacy_signals && (
                        <Grid item xs={12} md={6}>
                            <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.successBorder}` }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <TrendingUpIcon sx={{ color: PALETTE.success, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Efficacy Signals</Typography>
                                </Box>
                                {typeof interim.efficacy_signals === 'string' ? (
                                    <Typography variant="body2" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{interim.efficacy_signals}</Typography>
                                ) : (
                                    Object.entries(interim.efficacy_signals).map(([k, v], i) => (
                                        <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.8, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                            <Typography variant="body2" color="text.secondary" fontWeight={600}>{k.replace(/_/g, ' ')}</Typography>
                                            <Typography variant="body2" fontWeight={700} sx={{ maxWidth: '60%', textAlign: 'right' }}>
                                                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                                            </Typography>
                                        </Box>
                                    ))
                                )}
                            </Paper>
                        </Grid>
                    )}

                    {/* DSMB Recommendation */}
                    {interim.recommendation && (
                        <Grid item xs={12}>
                            <Alert severity={interim.recommendation.toLowerCase().includes('stop') ? 'error' : interim.recommendation.toLowerCase().includes('modif') ? 'warning' : 'success'}
                                sx={{ '& .MuiAlert-message': { fontWeight: 600 } }}>
                                DSMB Recommendation: {interim.recommendation}
                            </Alert>
                        </Grid>
                    )}

                    {/* Statistical Notes */}
                    {data.statistical_notes && (
                        <Grid item xs={12}>
                            <Paper sx={{ p: 2, bgcolor: PALETTE.bgAlt }}>
                                <Typography variant="caption" fontWeight={700} color="text.secondary">STATISTICAL NOTES</Typography>
                                <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
                                    {typeof data.statistical_notes === 'string' ? data.statistical_notes : JSON.stringify(data.statistical_notes, null, 2)}
                                </Typography>
                            </Paper>
                        </Grid>
                    )}
                </Grid>
            )}
        </PageShell>
    );
}
