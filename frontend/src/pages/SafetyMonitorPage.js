import React, { useState, useEffect, useMemo } from 'react';
import { Box, Grid, Paper, Typography, Chip, CircularProgress, Tooltip, LinearProgress, Alert, Tabs, Tab, Select, MenuItem, FormControl, InputLabel } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import ShieldIcon from '@mui/icons-material/Shield';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import PersonIcon from '@mui/icons-material/Person';
import ScienceIcon from '@mui/icons-material/Science';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import useSSE from '../hooks/useSSE';
import PALETTE from '../constants/colors';

const GRADE_CONFIG = [
    { label: 'Mild', color: '#10B981', bg: '#ECFDF5', icon: '1' },
    { label: 'Moderate', color: '#F59E0B', bg: '#FFFBEB', icon: '2' },
    { label: 'Severe', color: '#EF4444', bg: '#FEF2F2', icon: '3' },
    { label: 'Life-threatening', color: '#991B1B', bg: '#FEE2E2', icon: '4' },
    { label: 'Death', color: '#1F2937', bg: '#F3F4F6', icon: '5' },
];

function StatCard({ title, value, subtitle, icon, color, bgColor }) {
    return (
        <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${bgColor || PALETTE.borderLight}`, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: -8, right: -8, opacity: 0.08, transform: 'rotate(15deg)' }}>
                {React.cloneElement(icon, { sx: { fontSize: 80, color } })}
            </Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.65rem', letterSpacing: 1 }}>{title}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, color, my: 0.5 }}>{value}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Paper>
    );
}

export default function SafetyMonitorPage() {
    const navigate = useNavigate();
    const { events } = useSSE();
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [safetyData, setSafetyData] = useState(null);
    const [dataSources, setDataSources] = useState(null);
    const [loading, setLoading] = useState(true);
    const [detailTab, setDetailTab] = useState(0);

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    useEffect(() => {
        setLoading(true);
        axios.get(`${API_BASE_URL}${API.trials}`, { headers })
            .then((r) => {
                const list = r.data.trials || [];
                setTrials(list);
                if (list.length > 0 && !selectedTrial) {
                    const completed = list.find(t => t.pipeline_status === 'complete');
                    setSelectedTrial(completed || list[0]);
                }
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        if (!selectedTrial) { setSafetyData(null); return; }
        const tid = selectedTrial.trial_id || selectedTrial.id;
        Promise.all([
            axios.get(`${API_BASE_URL}${API.fdaTrialState(tid)}`, { headers }).catch(() => null),
            axios.get(`${API_BASE_URL}${API.trialDetail(tid)}`, { headers }).catch(() => null),
        ]).then(([stateRes, trialRes]) => {
            const state = stateRes?.data || {};
            const outputs = state.agent_outputs || trialRes?.data?.pipeline_state?.agent_outputs || {};
            let sm = outputs.safety_monitor?.result || outputs.safety_monitor || null;
            if (sm && !sm.adverse_events && state.safety_data) {
                sm = { ...sm, ...state.safety_data, total_aes: (state.safety_data.adverse_events || []).length };
            }
            if (!sm && state.safety_data && (state.safety_data.adverse_events || []).length > 0) {
                const sd = state.safety_data;
                const aes = sd.adverse_events || [];
                sm = {
                    adverse_events: aes,
                    total_aes: aes.length,
                    sae_count: aes.filter(a => a.is_sae).length,
                    susar_count: aes.filter(a => a.is_susar).length,
                    safety_status: aes.some(a => a.is_sae) ? 'caution' : 'clear',
                    labs: sd.labs || [],
                    vitals: sd.vitals || [],
                    grade_distribution: aes.reduce((acc, ae) => {
                        const g = ae.ctcae_grade || 0;
                        acc[`grade_${g}`] = (acc[`grade_${g}`] || 0) + 1;
                        return acc;
                    }, {}),
                    patients_monitored: new Set([...aes.map(a => a.patient_id), ...(sd.labs || []).map(l => l.patient_id)]).size,
                };
            }
            setSafetyData(sm);
            setDataSources(state.data_sources || null);
        });
    }, [selectedTrial]);

    const result = safetyData?.result || safetyData || {};
    const totalAEs = result.total_aes || result.ae_count || 0;
    const saeCount = result.sae_count || result.serious_aes || 0;
    const susarCount = result.susar_count || 0;
    const aeList = result.adverse_events || result.ae_list || [];
    const gradeDistribution = result.grade_distribution || result.ctcae_distribution || {};
    const safetySignals = result.safety_signals || [];
    const recommendations = result.recommendations || result.actions || [];

    const gradeCounts = useMemo(() => {
        return GRADE_CONFIG.map((_, i) => {
            const g = i + 1;
            return gradeDistribution[`grade_${g}`] || gradeDistribution[`Grade ${g}`] || gradeDistribution[g] || 0;
        });
    }, [gradeDistribution]);

    const maxGrade = Math.max(...gradeCounts, 1);

    return (
        <PageShell
            title="Safety Monitoring"
            subtitle={<>Continuous <ExplainableLabel term="Pharmacovigilance">pharmacovigilance</ExplainableLabel> by SafetyMonitor agent</>}
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {dataSources && dataSources.apis_used && (
                        <Tooltip title={`Data from: ${dataSources.apis_used.join(', ')}`}>
                            <Chip
                                icon={<ScienceIcon sx={{ fontSize: 12 }} />}
                                label={dataSources.apis_used.includes('openfda_faers') ? 'Real AEs (OpenFDA)' : dataSources.apis_used.includes('synthetic_safety') ? 'Synthetic Data' : 'Mixed Sources'}
                                size="small"
                                sx={{ bgcolor: dataSources.apis_used.includes('openfda_faers') ? '#E3F2FD' : '#FFF3E0', color: dataSources.apis_used.includes('openfda_faers') ? '#1565C0' : '#E65100', fontWeight: 700, fontSize: '0.65rem', height: 22 }}
                            />
                        </Tooltip>
                    )}
                    <Tooltip title="All patient data is HIPAA de-identified">
                        <Chip icon={<ShieldIcon sx={{ fontSize: 12 }} />} label="De-Identified" size="small"
                            sx={{ bgcolor: '#E8F5E9', color: '#2E7D32', fontWeight: 700, fontSize: '0.65rem', height: 22 }} />
                    </Tooltip>
                </Box>
            }
        >
            {loading ? (
                <Box sx={{ textAlign: 'center', py: 8 }}><CircularProgress /></Box>
            ) : trials.length === 0 ? (
                <Alert severity="info">No trials available. Upload a protocol PDF to begin.</Alert>
            ) : (
                <>
                    {/* Trial selector dropdown */}
                    <FormControl size="small" sx={{ mb: 3, minWidth: 320 }}>
                        <InputLabel>Select Trial</InputLabel>
                        <Select
                            value={selectedTrial?.id || ''}
                            label="Select Trial"
                            onChange={(e) => {
                                const t = trials.find(t => t.id === e.target.value);
                                if (t) setSelectedTrial(t);
                            }}
                        >
                            {trials.map((t) => (
                                <MenuItem key={t.id} value={t.id}>
                                    {t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    {/* KPI row */}
                    <Grid container spacing={2} sx={{ mb: 3 }}>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Safety Status" value={saeCount > 0 ? 'SIGNAL' : 'CLEAR'}
                                subtitle={saeCount > 0 ? `${saeCount} SAE(s) detected` : 'No active safety signals'}
                                icon={<HealthAndSafetyIcon />}
                                color={saeCount > 0 ? PALETTE.error : PALETTE.success}
                                bgColor={saeCount > 0 ? '#FEE2E2' : '#ECFDF5'} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Total AEs" value={totalAEs}
                                subtitle={`${susarCount} SUSAR(s)`}
                                icon={<WarningAmberIcon />}
                                color={totalAEs > 5 ? '#F59E0B' : PALETTE.info} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Serious AEs" value={saeCount}
                                subtitle={saeCount > 0 ? 'Requires DSMB review' : 'None reported'}
                                icon={<ErrorIcon />}
                                color={saeCount > 0 ? PALETTE.error : PALETTE.success} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Patients Monitored" value={aeList.length > 0 ? new Set(aeList.map(a => a.patient_id)).size : '—'}
                                subtitle="Under active monitoring"
                                icon={<PersonIcon />}
                                color={PALETTE.info} />
                        </Grid>
                    </Grid>

                    <Grid container spacing={2.5}>
                        {/* Left: CTCAE Grading */}
                        <Grid item xs={12} md={4}>
                            <Paper sx={{ p: 2.5, borderRadius: 2 }}>
                                <Typography variant="subtitle2" fontWeight={700} mb={2} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <MonitorHeartIcon sx={{ fontSize: 16, color: PALETTE.error }} />
                                    <ExplainableLabel term="CTCAE">CTCAE Severity</ExplainableLabel>
                                </Typography>
                                {GRADE_CONFIG.map((grade, i) => (
                                    <Box key={i} sx={{ mb: 1.5 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.3 }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <Chip label={`G${grade.icon}`} size="small" sx={{
                                                    width: 28, height: 22, fontSize: '0.65rem', fontWeight: 800,
                                                    bgcolor: grade.bg, color: grade.color, borderRadius: 1,
                                                }} />
                                                <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{grade.label}</Typography>
                                            </Box>
                                            <Typography variant="body2" fontWeight={gradeCounts[i] > 0 ? 800 : 400} sx={{ color: gradeCounts[i] > 0 ? grade.color : 'text.secondary' }}>
                                                {gradeCounts[i]}
                                            </Typography>
                                        </Box>
                                        <LinearProgress variant="determinate" value={maxGrade > 0 ? (gradeCounts[i] / maxGrade) * 100 : 0}
                                            sx={{ height: 6, borderRadius: 3, bgcolor: '#F3F4F6', '& .MuiLinearProgress-bar': { bgcolor: grade.color, borderRadius: 3 } }} />
                                    </Box>
                                ))}
                            </Paper>

                            {safetySignals.length > 0 && (
                                <Paper sx={{ p: 2.5, mt: 2, borderRadius: 2, border: `1px solid ${PALETTE.errorBorder}` }}>
                                    <Typography variant="subtitle2" fontWeight={700} mb={1.5} color={PALETTE.error} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <TrendingUpIcon sx={{ fontSize: 16 }} /> Safety Signals
                                    </Typography>
                                    {safetySignals.slice(0, 5).map((sig, i) => (
                                        <Alert key={i} severity="warning" sx={{ mb: 1, py: 0, '& .MuiAlert-message': { fontSize: '0.75rem' } }}>
                                            {sig.description || sig.signal || sig}
                                        </Alert>
                                    ))}
                                </Paper>
                            )}
                        </Grid>

                        {/* Right: AE List + Recommendations */}
                        <Grid item xs={12} md={8}>
                            <Paper sx={{ borderRadius: 2 }}>
                                <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)}
                                    sx={{ px: 2, borderBottom: `1px solid ${PALETTE.borderLight}`, minHeight: 40, '& .MuiTab-root': { minHeight: 40, fontSize: '0.8rem', textTransform: 'none', fontWeight: 600 } }}>
                                    <Tab label={`Adverse Events (${aeList.length})`} />
                                    <Tab label={`Recommendations (${typeof recommendations === 'object' ? (Array.isArray(recommendations) ? recommendations.length : Object.keys(recommendations).length) : 0})`} />
                                </Tabs>

                                {detailTab === 0 && (
                                    <Box sx={{ p: 2, maxHeight: 480, overflowY: 'auto' }}>
                                        {aeList.length === 0 ? (
                                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                                <CheckCircleIcon sx={{ fontSize: 48, color: PALETTE.success, mb: 1 }} />
                                                <Typography variant="body1" fontWeight={600} color="text.secondary">No Adverse Events Recorded</Typography>
                                                <Typography variant="caption" color="text.secondary">Safety monitoring is active and continuous</Typography>
                                            </Box>
                                        ) : (
                                            aeList.map((ae, i) => (
                                                <Box key={i} sx={{
                                                    p: 1.5, mb: 1, borderRadius: 1.5,
                                                    borderLeft: `4px solid ${ae.is_sae ? PALETTE.error : ae.ctcae_grade >= 3 ? '#F59E0B' : '#10B981'}`,
                                                    bgcolor: ae.is_sae ? '#FEF2F2' : 'rgba(0,0,0,0.015)',
                                                    '&:hover': { bgcolor: ae.is_sae ? '#FEE2E2' : 'rgba(0,0,0,0.03)' },
                                                }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                                                        <Typography variant="body2" fontWeight={700} sx={{ flex: 1 }}>
                                                            {ae.ae_term || ae.meddra_pt || ae.description || `AE #${i + 1}`}
                                                        </Typography>
                                                        {ae.is_sae && <Chip label="SAE" size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: PALETTE.error, color: '#fff', fontWeight: 700 }} />}
                                                        {ae.is_susar && <Chip label="SUSAR" size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: '#FF6F00', color: '#fff', fontWeight: 700 }} />}
                                                        {ae.ctcae_grade && <Chip label={`G${ae.ctcae_grade}`} size="small" sx={{
                                                            height: 18, fontSize: '0.6rem', fontWeight: 700,
                                                            bgcolor: GRADE_CONFIG[Math.min(ae.ctcae_grade - 1, 4)]?.bg,
                                                            color: GRADE_CONFIG[Math.min(ae.ctcae_grade - 1, 4)]?.color,
                                                        }} />}
                                                    </Box>
                                                    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                                                        {ae.patient_id && <Typography variant="caption" color="text.secondary"><strong>Patient:</strong> {ae.patient_id}</Typography>}
                                                        {ae.severity && <Typography variant="caption" color="text.secondary"><strong>Severity:</strong> {ae.severity}</Typography>}
                                                        {ae.relationship && <Typography variant="caption" color="text.secondary"><strong>Relatedness:</strong> {ae.relationship}</Typography>}
                                                        {ae.outcome && <Typography variant="caption" color="text.secondary"><strong>Outcome:</strong> {ae.outcome}</Typography>}
                                                    </Box>
                                                    {ae.narrative && (
                                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, fontStyle: 'italic' }}>
                                                            {ae.narrative.substring(0, 150)}{ae.narrative.length > 150 ? '...' : ''}
                                                        </Typography>
                                                    )}
                                                </Box>
                                            ))
                                        )}
                                    </Box>
                                )}

                                {detailTab === 1 && (
                                    <Box sx={{ p: 2, maxHeight: 480, overflowY: 'auto' }}>
                                        {(Array.isArray(recommendations) ? recommendations : Object.values(recommendations || {})).length === 0 ? (
                                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                                <ScienceIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                                                <Typography variant="body1" fontWeight={600} color="text.secondary">No Recommendations Yet</Typography>
                                            </Box>
                                        ) : (
                                            (Array.isArray(recommendations) ? recommendations : Object.entries(recommendations).map(([k, v]) => ({ category: k, text: v }))).map((rec, i) => (
                                                <Alert key={i} severity="info" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                                    {typeof rec === 'string' ? rec : `${rec.category || ''}: ${rec.text || rec.recommendation || JSON.stringify(rec)}`}
                                                </Alert>
                                            ))
                                        )}
                                    </Box>
                                )}
                            </Paper>
                        </Grid>
                    </Grid>
                </>
            )}
        </PageShell>
    );
}
