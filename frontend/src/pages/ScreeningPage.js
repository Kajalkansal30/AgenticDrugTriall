import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, IconButton, Tooltip, LinearProgress, Alert, Select, MenuItem,
    FormControl, InputLabel, Collapse,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import PersonIcon from '@mui/icons-material/Person';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import HelpIcon from '@mui/icons-material/Help';
import ScienceIcon from '@mui/icons-material/Science';
import ShieldIcon from '@mui/icons-material/Shield';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import BlockIcon from '@mui/icons-material/Block';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

const STATUS_CONFIG = {
    ELIGIBLE: { color: PALETTE.success, bgcolor: PALETTE.successBg, icon: <CheckCircleIcon sx={{ fontSize: 14 }} />, label: 'Eligible' },
    POTENTIALLY_ELIGIBLE: { color: '#ED6C02', bgcolor: '#FFF4E5', icon: <HelpIcon sx={{ fontSize: 14 }} />, label: 'Potentially Eligible' },
    INELIGIBLE: { color: '#D32F2F', bgcolor: '#FDEDED', icon: <CancelIcon sx={{ fontSize: 14 }} />, label: 'Ineligible' },
    UNKNOWN: { color: '#666', bgcolor: '#f5f5f5', icon: <HelpIcon sx={{ fontSize: 14 }} />, label: 'Unknown' },
};

function PatientDetailPanel({ patient }) {
    const inclDetails = patient.inclusion_details || [];
    const exclDetails = patient.exclusion_details || [];
    const concerns = patient.concerns || [];
    const reasoning = patient.reasoning_summary || patient.reasoning || '';

    return (
        <Box sx={{ p: 2, bgcolor: 'rgba(0,0,0,0.015)' }}>
            <Grid container spacing={2}>
                {reasoning && (
                    <Grid item xs={12}>
                        <Box sx={{ p: 1.5, bgcolor: PALETTE.infoBg, borderRadius: 1.5, border: `1px solid ${PALETTE.infoBorder}` }}>
                            <Typography variant="caption" fontWeight={700} color={PALETTE.info} sx={{ mb: 0.5, display: 'block' }}>
                                Reasoning Summary
                            </Typography>
                            <Typography variant="body2" sx={{ fontSize: '0.82rem', lineHeight: 1.5 }}>{reasoning}</Typography>
                        </Box>
                    </Grid>
                )}

                {inclDetails.length > 0 && (
                    <Grid item xs={12} md={6}>
                        <Paper variant="outlined" sx={{ p: 1.5, border: `1px solid ${PALETTE.successBorder}` }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.success, mb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <CheckCircleIcon sx={{ fontSize: 14 }} /> Inclusion Criteria ({inclDetails.length})
                            </Typography>
                            {inclDetails.map((d, i) => (
                                <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.75, borderBottom: i < inclDetails.length - 1 ? `1px solid ${PALETTE.borderLight}` : 'none', alignItems: 'flex-start' }}>
                                    {d.met ? (
                                        <CheckCircleIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} />
                                    ) : (
                                        <CancelIcon sx={{ fontSize: 14, color: PALETTE.error, mt: 0.3 }} />
                                    )}
                                    <Box sx={{ flex: 1, minWidth: 0 }}>
                                        <Typography variant="body2" sx={{ fontSize: '0.78rem', lineHeight: 1.4 }}>
                                            {d.text || d.criterion || d.criteria || `Criterion ${i + 1}`}
                                        </Typography>
                                        {d.evidence && (
                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25, fontStyle: 'italic' }}>
                                                {d.evidence}
                                            </Typography>
                                        )}
                                    </Box>
                                </Box>
                            ))}
                        </Paper>
                    </Grid>
                )}

                {exclDetails.length > 0 && (
                    <Grid item xs={12} md={6}>
                        <Paper variant="outlined" sx={{ p: 1.5, border: `1px solid ${PALETTE.errorBorder}` }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.error, mb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <BlockIcon sx={{ fontSize: 14 }} /> Exclusion Criteria ({exclDetails.length})
                            </Typography>
                            {exclDetails.map((d, i) => {
                                const triggered = d.met || d.triggered;
                                return (
                                    <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.75, borderBottom: i < exclDetails.length - 1 ? `1px solid ${PALETTE.borderLight}` : 'none', alignItems: 'flex-start' }}>
                                        {triggered ? (
                                            <CancelIcon sx={{ fontSize: 14, color: PALETTE.error, mt: 0.3 }} />
                                        ) : (
                                            <CheckCircleIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} />
                                        )}
                                        <Box sx={{ flex: 1, minWidth: 0 }}>
                                            <Typography variant="body2" sx={{ fontSize: '0.78rem', lineHeight: 1.4, color: triggered ? PALETTE.error : 'text.primary' }}>
                                                {d.text || d.criterion || d.criteria || `Exclusion ${i + 1}`}
                                            </Typography>
                                            {d.evidence && (
                                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25, fontStyle: 'italic' }}>
                                                    {d.evidence}
                                                </Typography>
                                            )}
                                        </Box>
                                    </Box>
                                );
                            })}
                        </Paper>
                    </Grid>
                )}

                {concerns.length > 0 && (
                    <Grid item xs={12}>
                        <Alert severity="warning" sx={{ '& .MuiAlert-message': { fontSize: '0.82rem' } }}>
                            <strong>Concerns:</strong> {concerns.join(' · ')}
                        </Alert>
                    </Grid>
                )}

                {inclDetails.length === 0 && exclDetails.length === 0 && !reasoning && (
                    <Grid item xs={12}>
                        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 1 }}>
                            No detailed criteria breakdown available for this patient.
                        </Typography>
                    </Grid>
                )}
            </Grid>
        </Box>
    );
}

function PatientRow({ patient, index }) {
    const [expanded, setExpanded] = useState(false);
    const status = patient.eligibility_status || patient.status || 'UNKNOWN';
    const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.UNKNOWN;
    const hasDetails = (patient.inclusion_details?.length || 0) > 0
        || (patient.exclusion_details?.length || 0) > 0
        || patient.reasoning_summary || patient.reasoning
        || (patient.concerns?.length || 0) > 0;

    return (
        <>
            <TableRow hover sx={{ cursor: hasDetails ? 'pointer' : 'default', '& td': { borderBottom: expanded ? 'none' : undefined } }}
                onClick={() => hasDetails && setExpanded(!expanded)}>
                <TableCell sx={{ fontSize: '0.75rem', fontWeight: 600, fontFamily: 'monospace' }}>
                    {patient.patient_id}
                    {patient.is_deidentified && (
                        <ShieldIcon sx={{ fontSize: 10, color: '#2E7D32', ml: 0.5, verticalAlign: 'text-top' }} />
                    )}
                </TableCell>
                <TableCell>
                    <Chip label={cfg.label} size="small" icon={cfg.icon}
                        sx={{ bgcolor: cfg.bgcolor, color: cfg.color, fontSize: '0.65rem', fontWeight: 700, height: 22 }} />
                </TableCell>
                <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <LinearProgress variant="determinate" value={(patient.score || 0) * 100}
                            sx={{ flex: 1, height: 4, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.05)',
                                '& .MuiLinearProgress-bar': {
                                    bgcolor: (patient.score || 0) > 0.7 ? PALETTE.success : (patient.score || 0) > 0.4 ? '#ED6C02' : PALETTE.error,
                                } }} />
                        <Typography variant="caption" fontWeight={700} sx={{ minWidth: 30 }}>
                            {((patient.score || 0) * 100).toFixed(0)}%
                        </Typography>
                    </Box>
                </TableCell>
                <TableCell sx={{ fontSize: '0.8rem' }}>
                    {patient.age_group || (patient.age ? `${Math.floor(patient.age / 10) * 10}-${Math.floor(patient.age / 10) * 10 + 9}` : '—')}
                </TableCell>
                <TableCell sx={{ fontSize: '0.8rem' }}>{patient.criteria_met || 0}/{patient.criteria_total || 0}</TableCell>
                <TableCell sx={{ fontSize: '0.8rem', color: patient.hard_exclusions > 0 ? '#D32F2F' : 'inherit' }}>
                    {patient.hard_exclusions || 0} hard / {patient.exclusions_triggered || 0} total
                </TableCell>
                <TableCell sx={{ width: 32 }}>
                    {hasDetails && (
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}>
                            {expanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                        </IconButton>
                    )}
                </TableCell>
            </TableRow>
            {expanded && (
                <TableRow>
                    <TableCell colSpan={7} sx={{ p: 0 }}>
                        <Collapse in={expanded} timeout="auto" unmountOnExit>
                            <PatientDetailPanel patient={patient} />
                        </Collapse>
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

export default function ScreeningPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [screeningData, setScreeningData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState('ALL');

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchTrials = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API_BASE_URL}${API.trials}`, { headers });
            const list = res.data.trials || [];
            setTrials(list);
            if (list.length > 0 && !selectedTrial) {
                const completed = list.find(t => t.pipeline_status === 'complete');
                setSelectedTrial(completed || list[0]);
            }
        } catch (e) { console.error(e); }
        setLoading(false);
    };

    const fetchScreening = async (trialId) => {
        try {
            const [trialRes, stateRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
            ]);
            const outputs = trialRes?.data?.pipeline_state?.agent_outputs
                || stateRes?.data?.agent_outputs || {};
            const pm = outputs.patient_matcher || {};

            // Navigate nested result structures
            let result = pm;
            if (pm.result?.result) result = pm.result.result;
            else if (pm.result) result = pm.result;

            if (result.screened_patients || result.eligibility_breakdown) {
                setScreeningData(result);
            } else {
                setScreeningData(null);
            }
        } catch { setScreeningData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => {
        if (selectedTrial) fetchScreening(selectedTrial.trial_id || selectedTrial.id);
    }, [selectedTrial]);

    const allPatients = screeningData?.screened_patients || screeningData?.eligibility_breakdown || [];
    const summary = screeningData?.summary || {};
    const isDeidentified = allPatients.some(p => p.is_deidentified);

    const patients = filterStatus === 'ALL'
        ? allPatients
        : allPatients.filter(p => (p.eligibility_status || p.status) === filterStatus);

    const statusCounts = {
        ELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'ELIGIBLE').length,
        POTENTIALLY_ELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'POTENTIALLY_ELIGIBLE').length,
        INELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'INELIGIBLE').length,
    };

    return (
        <PageShell
            title="Patient Screening"
            subtitle={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <span>Agent-generated eligibility results with detailed reasoning</span>
                    {isDeidentified && (
                        <Tooltip title="Patient data has been de-identified per HIPAA Safe Harbor">
                            <Chip icon={<ShieldIcon sx={{ fontSize: 12 }} />} label="De-Identified" size="small"
                                sx={{ bgcolor: '#E8F5E9', color: '#2E7D32', fontWeight: 700, fontSize: '0.65rem', height: 20 }} />
                        </Tooltip>
                    )}
                </Box>
            }
            actions={<Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchScreening(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>}
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2, minWidth: 360 }}>
                    <InputLabel>Filter by Trial</InputLabel>
                    <Select
                        value={selectedTrial?.trial_id || ''}
                        label="Filter by Trial"
                        onChange={(e) => {
                            const t = trials.find(tr => tr.trial_id === e.target.value);
                            setSelectedTrial(t || null);
                            setFilterStatus('ALL');
                        }}
                    >
                        {trials.map((t) => (
                            <MenuItem key={t.id} value={t.trial_id}>
                                {t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            {!selectedTrial ? (
                <Paper sx={{ p: 4, textAlign: 'center' }}>
                    <PersonIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">Select a trial to view screening results</Typography>
                </Paper>
            ) : !screeningData ? (
                <Paper sx={{ p: 4, textAlign: 'center' }}>
                    <ScienceIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No screening data available</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        Screening results will appear here after the PatientMatcher agent completes processing.
                        If this trial has completed but data is missing, the pipeline cache may have been reset — please re-run the trial or check the trial detail page.
                    </Typography>
                </Paper>
            ) : (
                <>
                    {/* Summary Cards */}
                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        {[
                            { label: 'Total Screened', value: summary.total_screened || allPatients.length, color: PALETTE.info, filter: 'ALL' },
                            { label: 'Eligible', value: summary.eligible || statusCounts.ELIGIBLE, color: PALETTE.success, filter: 'ELIGIBLE' },
                            { label: 'Potentially Eligible', value: summary.potentially_eligible || statusCounts.POTENTIALLY_ELIGIBLE, color: '#ED6C02', filter: 'POTENTIALLY_ELIGIBLE' },
                            { label: 'Ineligible', value: summary.ineligible || statusCounts.INELIGIBLE, color: '#D32F2F', filter: 'INELIGIBLE' },
                        ].map((card) => (
                            <Grid item xs={3} key={card.label}>
                                <Paper
                                    sx={{
                                        p: 2, textAlign: 'center', cursor: 'pointer',
                                        border: filterStatus === card.filter ? `2px solid ${card.color}` : '2px solid transparent',
                                        transition: 'border 0.15s',
                                        '&:hover': { border: `2px solid ${card.color}40` },
                                    }}
                                    onClick={() => setFilterStatus(filterStatus === card.filter ? 'ALL' : card.filter)}
                                >
                                    <Typography variant="h4" fontWeight={800} sx={{ color: card.color }}>{card.value}</Typography>
                                    <Typography variant="caption" color="text.secondary" fontWeight={600}>{card.label}</Typography>
                                </Paper>
                            </Grid>
                        ))}
                    </Grid>

                    {isDeidentified && (
                        <Alert severity="info" icon={<ShieldIcon />} sx={{ mb: 2 }}>
                            <strong>HIPAA De-Identified:</strong> Patient names removed, IDs pseudonymized, ages generalized to 10-year bands.
                        </Alert>
                    )}

                    {filterStatus !== 'ALL' && (
                        <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="body2" color="text.secondary">
                                Showing {patients.length} {filterStatus.replace(/_/g, ' ').toLowerCase()} patients
                            </Typography>
                            <Chip label="Clear filter" size="small" onClick={() => setFilterStatus('ALL')}
                                sx={{ cursor: 'pointer', fontSize: '0.7rem', height: 22 }} />
                        </Box>
                    )}

                    {/* Patient Table */}
                    <Paper sx={{ overflow: 'hidden' }}>
                        <TableContainer sx={{ maxHeight: 600 }}>
                            <Table stickyHeader size="small">
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>
                                            <ExplainableLabel term="Pseudonymization">Patient ID</ExplainableLabel>
                                        </TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Status</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Score</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Age Group</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Criteria Met</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Exclusions</TableCell>
                                        <TableCell sx={{ width: 32 }} />
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {patients.map((p, i) => (
                                        <PatientRow key={p.patient_id || i} patient={p} index={i} />
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    </Paper>
                </>
            )}
        </PageShell>
    );
}
