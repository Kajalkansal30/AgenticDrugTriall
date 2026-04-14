import React, { useState, useEffect, useMemo } from 'react';
import { Box, Grid, Paper, Typography, Chip, CircularProgress, Tooltip, LinearProgress, Alert, Tabs, Tab, Select, MenuItem, FormControl, InputLabel } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import BugReportIcon from '@mui/icons-material/BugReport';
import ShieldIcon from '@mui/icons-material/Shield';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import StorageIcon from '@mui/icons-material/Storage';
import QueryStatsIcon from '@mui/icons-material/QueryStats';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import TimerIcon from '@mui/icons-material/Timer';
import AssignmentLateIcon from '@mui/icons-material/AssignmentLate';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

const CATEGORY_MAP = {
    out_of_range: { code: 'OOR', label: 'Out of Range', color: '#F59E0B', bg: '#FFFBEB' },
    missing: { code: 'MIS', label: 'Missing Data', color: '#EF4444', bg: '#FEF2F2' },
    inconsistent: { code: 'INC', label: 'Inconsistent', color: '#8B5CF6', bg: '#F5F3FF' },
    protocol_deviation: { code: 'DEV', label: 'Protocol Deviation', color: '#EC4899', bg: '#FDF2F8' },
    timing: { code: 'TIM', label: 'Timing', color: '#0EA5E9', bg: '#F0F9FF' },
    critical: { code: 'CRT', label: 'Critical', color: '#DC2626', bg: '#FEE2E2' },
    other: { code: 'OTH', label: 'Other', color: '#6B7280', bg: '#F3F4F6' },
};

function StatCard({ title, value, subtitle, icon, color }) {
    return (
        <Paper sx={{ p: 2.5, borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: -8, right: -8, opacity: 0.08, transform: 'rotate(15deg)' }}>
                {React.cloneElement(icon, { sx: { fontSize: 80, color } })}
            </Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.65rem', letterSpacing: 1 }}>{title}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, color, my: 0.5 }}>{value}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Paper>
    );
}

export default function DataQualityPage() {
    const navigate = useNavigate();
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [dqData, setDqData] = useState(null);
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
        if (!selectedTrial) { setDqData(null); return; }
        const tid = selectedTrial.trial_id || selectedTrial.id;
        Promise.all([
            axios.get(`${API_BASE_URL}${API.fdaTrialState(tid)}`, { headers }).catch(() => null),
            axios.get(`${API_BASE_URL}${API.trialDetail(tid)}`, { headers }).catch(() => null),
        ]).then(([stateRes, trialRes]) => {
            const state = stateRes?.data || {};
            const outputs = state.agent_outputs || trialRes?.data?.pipeline_state?.agent_outputs || {};
            let dq = outputs.data_quality_agent?.result || outputs.data_quality_agent || null;
            if (dq && dq.status === 'awaiting_data' && state.data_entries && state.data_entries.length > 0) {
                const entries = state.data_entries;
                const issues = entries.filter(e => e._issue);
                dq = {
                    ...dq,
                    status: 'queries_generated',
                    data_entries: entries,
                    queries: issues.map((e, i) => ({
                        query_id: `DQ-${i + 1}`,
                        entry_id: e.entry_id,
                        patient_id: e.patient_id,
                        form: e.form,
                        field: e.field,
                        value: e.value,
                        issue: e._issue,
                        category: e._issue.split(':')[0] || 'other',
                        severity: e._issue.includes('critical') ? 'critical' : e._issue.includes('inconsistent') ? 'major' : 'minor',
                        auto_resolved: false,
                    })),
                    summary: {
                        total_reviewed: entries.length,
                        issues_found: issues.length,
                        auto_resolved: 0,
                        queries_generated: issues.length,
                    },
                };
            }
            setDqData(dq);
            setDataSources(state.data_sources || null);
        });
    }, [selectedTrial]);

    const result = dqData?.result || dqData || {};
    const queriesGenerated = result.queries_generated || result.total_queries || 0;
    const autoResolved = result.auto_resolved || 0;
    const openQueries = queriesGenerated - autoResolved;
    const queryList = result.queries || result.data_queries || [];

    const categoryCounts = useMemo(() => {
        const counts = {};
        queryList.forEach(q => {
            const cat = q._issue?.split(':')[0] || q.category || q.type || 'other';
            counts[cat] = (counts[cat] || 0) + 1;
        });
        return counts;
    }, [queryList]);

    const maxCat = Math.max(...Object.values(categoryCounts), 1);

    return (
        <PageShell
            title="Data Quality"
            subtitle={<>Continuous <ExplainableLabel term="eCRF">eCRF</ExplainableLabel> & <ExplainableLabel term="ALCOA+">ALCOA+</ExplainableLabel> monitoring</>}
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {dataSources && dataSources.apis_used && (
                        <Tooltip title={`Data from: ${dataSources.apis_used.join(', ')}`}>
                            <Chip
                                icon={<StorageIcon sx={{ fontSize: 12 }} />}
                                label={dataSources.apis_used.includes('hapi_fhir') ? 'Real Patients (FHIR)' : dataSources.apis_used.includes('synthetic_patients') ? 'Synthetic Data' : 'Mixed Sources'}
                                size="small"
                                sx={{ bgcolor: dataSources.apis_used.includes('hapi_fhir') ? '#E3F2FD' : '#FFF3E0', color: dataSources.apis_used.includes('hapi_fhir') ? '#1565C0' : '#E65100', fontWeight: 700, fontSize: '0.65rem', height: 22 }}
                            />
                        </Tooltip>
                    )}
                    <Tooltip title="All eCRF data is HIPAA de-identified">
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

                    {result.status === 'awaiting_data' ? (
                        <Paper sx={{ p: 3, borderRadius: 2, border: `1px solid ${PALETTE.infoBorder}` }}>
                            <Alert severity="info" sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.9rem' } }}>
                                {result.message || 'Awaiting patient data to begin quality review'}
                            </Alert>
                            {result.expected_trigger && (
                                <Typography variant="body2" sx={{ mb: 1.5, color: PALETTE.slate }}>
                                    <strong>Trigger:</strong> {result.expected_trigger}
                                </Typography>
                            )}
                            {(result.required_data || []).length > 0 && (
                                <Box sx={{ mb: 1.5 }}>
                                    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Required Data Sources</Typography>
                                    {result.required_data.map((item, i) => (
                                        <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
                                            <StorageIcon sx={{ fontSize: 14, color: PALETTE.info }} />
                                            <Typography variant="body2">{item}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                            )}
                            <Typography variant="body2" color="text.secondary">
                                The Data Quality agent will automatically begin monitoring once eCRF submissions, lab results, or site monitoring data is available.
                            </Typography>
                        </Paper>
                    ) : (
                    <>
                    {/* KPI row */}
                    <Grid container spacing={2} sx={{ mb: 3 }}>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Queries Generated" value={queriesGenerated}
                                subtitle="Auto-detected issues"
                                icon={<QueryStatsIcon />}
                                color={queriesGenerated > 10 ? PALETTE.warning : PALETTE.info} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Auto-Resolved" value={autoResolved}
                                subtitle="AI-resolved queries"
                                icon={<AutoFixHighIcon />}
                                color={PALETTE.success} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Open Queries" value={openQueries > 0 ? openQueries : 0}
                                subtitle={openQueries > 0 ? 'Requires manual review' : 'All clear'}
                                icon={<AssignmentLateIcon />}
                                color={openQueries > 5 ? PALETTE.error : openQueries > 0 ? PALETTE.warning : PALETTE.success} />
                        </Grid>
                        <Grid item xs={6} sm={3}>
                            <StatCard title="Scan Interval" value="30s"
                                subtitle="Continuous monitoring"
                                icon={<TimerIcon />}
                                color={PALETTE.teal} />
                        </Grid>
                    </Grid>

                    <Grid container spacing={2.5}>
                        {/* Left: Category breakdown */}
                        <Grid item xs={12} md={4}>
                            <Paper sx={{ p: 2.5, borderRadius: 2 }}>
                                <Typography variant="subtitle2" fontWeight={700} mb={2} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <StorageIcon sx={{ fontSize: 16, color: PALETTE.info }} />
                                    Query Categories
                                </Typography>
                                {Object.entries(CATEGORY_MAP).map(([key, cfg]) => {
                                    const count = categoryCounts[key] || 0;
                                    return (
                                        <Box key={key} sx={{ mb: 1.5 }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.3 }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Chip label={cfg.code} size="small" sx={{
                                                        width: 36, height: 22, fontSize: '0.6rem', fontWeight: 800,
                                                        bgcolor: cfg.bg, color: cfg.color, borderRadius: 1,
                                                    }} />
                                                    <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{cfg.label}</Typography>
                                                </Box>
                                                <Typography variant="body2" fontWeight={count > 0 ? 800 : 400}
                                                    sx={{ color: count > 0 ? cfg.color : 'text.secondary' }}>
                                                    {count}
                                                </Typography>
                                            </Box>
                                            <LinearProgress variant="determinate" value={maxCat > 0 ? (count / maxCat) * 100 : 0}
                                                sx={{ height: 6, borderRadius: 3, bgcolor: '#F3F4F6', '& .MuiLinearProgress-bar': { bgcolor: cfg.color, borderRadius: 3 } }} />
                                        </Box>
                                    );
                                })}
                            </Paper>
                        </Grid>

                        {/* Right: Query list + Summary */}
                        <Grid item xs={12} md={8}>
                            <Paper sx={{ borderRadius: 2 }}>
                                <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)}
                                    sx={{ px: 2, borderBottom: `1px solid ${PALETTE.borderLight}`, minHeight: 40,
                                        '& .MuiTab-root': { minHeight: 40, fontSize: '0.8rem', textTransform: 'none', fontWeight: 600 } }}>
                                    <Tab label={`Data Queries (${queryList.length})`} />
                                    <Tab label="Resolution Summary" />
                                </Tabs>

                                {detailTab === 0 && (
                                    <Box sx={{ p: 2, maxHeight: 480, overflowY: 'auto' }}>
                                        {queryList.length === 0 ? (
                                            <Box sx={{ textAlign: 'center', py: 6 }}>
                                                <CheckCircleIcon sx={{ fontSize: 48, color: PALETTE.success, mb: 1 }} />
                                                <Typography variant="body1" fontWeight={600} color="text.secondary">No Data Queries</Typography>
                                                <Typography variant="caption" color="text.secondary">eCRF data passes all validation checks</Typography>
                                            </Box>
                                        ) : (
                                            queryList.slice(0, 20).map((q, i) => {
                                                const issue = q._issue || q.description || q.query || '';
                                                const cat = issue.split(':')[0] || q.category || q.type || 'other';
                                                const cfg = CATEGORY_MAP[cat] || CATEGORY_MAP.other;
                                                const isResolved = q.status === 'resolved' || q.auto_resolved;
                                                return (
                                                    <Box key={i} sx={{
                                                        p: 1.5, mb: 1, borderRadius: 1.5,
                                                        borderLeft: `4px solid ${isResolved ? PALETTE.success : cfg.color}`,
                                                        bgcolor: isResolved ? '#ECFDF5' : 'rgba(0,0,0,0.015)',
                                                        opacity: isResolved ? 0.7 : 1,
                                                        '&:hover': { bgcolor: 'rgba(0,0,0,0.03)' },
                                                    }}>
                                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                                                            <Chip label={cfg.code} size="small" sx={{
                                                                height: 18, fontSize: '0.6rem', fontWeight: 700,
                                                                bgcolor: cfg.bg, color: cfg.color,
                                                            }} />
                                                            <Typography variant="body2" fontWeight={700} sx={{ flex: 1, fontSize: '0.8rem' }}>
                                                                {q.entry_id || `Q-${i + 1}`}
                                                            </Typography>
                                                            {q.patient_id && (
                                                                <Chip label={q.patient_id} size="small" variant="outlined"
                                                                    sx={{ height: 18, fontSize: '0.6rem', borderColor: PALETTE.borderLight }} />
                                                            )}
                                                            {isResolved && (
                                                                <Chip label="Resolved" size="small" sx={{
                                                                    height: 18, fontSize: '0.6rem', fontWeight: 700,
                                                                    bgcolor: '#ECFDF5', color: PALETTE.success,
                                                                }} />
                                                            )}
                                                        </Box>
                                                        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                                                            {q.form && <Typography variant="caption" color="text.secondary"><strong>Form:</strong> {q.form}</Typography>}
                                                            {q.field && <Typography variant="caption" color="text.secondary"><strong>Field:</strong> {q.field}</Typography>}
                                                        </Box>
                                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3 }}>
                                                            {typeof issue === 'string' ? issue.substring(0, 200) : JSON.stringify(issue).substring(0, 200)}
                                                        </Typography>
                                                    </Box>
                                                );
                                            })
                                        )}
                                    </Box>
                                )}

                                {detailTab === 1 && (
                                    <Box sx={{ p: 2.5 }}>
                                        <Grid container spacing={2}>
                                            <Grid item xs={6}>
                                                <Box sx={{ textAlign: 'center', p: 3, borderRadius: 2, bgcolor: '#ECFDF5' }}>
                                                    <Typography variant="h3" fontWeight={800} color={PALETTE.success}>{autoResolved}</Typography>
                                                    <Typography variant="caption" fontWeight={600}>Auto-Resolved</Typography>
                                                    <Typography variant="caption" display="block" color="text.secondary">Low-risk fixes applied by AI</Typography>
                                                </Box>
                                            </Grid>
                                            <Grid item xs={6}>
                                                <Box sx={{ textAlign: 'center', p: 3, borderRadius: 2, bgcolor: openQueries > 0 ? '#FFFBEB' : '#ECFDF5' }}>
                                                    <Typography variant="h3" fontWeight={800} color={openQueries > 0 ? PALETTE.warning : PALETTE.success}>{openQueries > 0 ? openQueries : 0}</Typography>
                                                    <Typography variant="caption" fontWeight={600}>Pending Review</Typography>
                                                    <Typography variant="caption" display="block" color="text.secondary">
                                                        {openQueries > 0 ? 'Requires manual attention' : 'All queries resolved'}
                                                    </Typography>
                                                </Box>
                                            </Grid>
                                        </Grid>
                                        {queriesGenerated > 0 && (
                                            <Box sx={{ mt: 2.5 }}>
                                                <Typography variant="caption" color="text.secondary" fontWeight={600}>Resolution Rate</Typography>
                                                <LinearProgress variant="determinate"
                                                    value={queriesGenerated > 0 ? (autoResolved / queriesGenerated) * 100 : 0}
                                                    sx={{ height: 12, borderRadius: 6, mt: 0.5, bgcolor: '#F3F4F6',
                                                        '& .MuiLinearProgress-bar': { bgcolor: PALETTE.success, borderRadius: 6 } }} />
                                                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.3, display: 'block' }}>
                                                    {queriesGenerated > 0 ? Math.round((autoResolved / queriesGenerated) * 100) : 0}% auto-resolved
                                                </Typography>
                                            </Box>
                                        )}
                                    </Box>
                                )}
                            </Paper>
                        </Grid>
                    </Grid>
                </>
                    )}
                </>
            )}
        </PageShell>
    );
}
