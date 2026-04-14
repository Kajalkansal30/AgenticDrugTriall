import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    IconButton, Tooltip, LinearProgress, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import GavelIcon from '@mui/icons-material/Gavel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import DescriptionIcon from '@mui/icons-material/Description';
import VerifiedIcon from '@mui/icons-material/Verified';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function RegulatoryPage() {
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
            const raw = outputs.regulatory_agent || {};
            const result = raw.result?.result || raw.result || raw;
            const pkg = result.submission_package || {};

            if (result.status && (pkg.checklist || []).length > 0) {
                setData(result);
                return;
            }

            const fdaRaw = outputs.fda_extractor || {};
            const fdaResult = fdaRaw.result?.result || fdaRaw.result || fdaRaw;
            const protoRaw = outputs.protocol_designer || {};
            const protoResult = protoRaw.result?.result || protoRaw.result || protoRaw;
            const protoData = protoResult.protocol_data || protoResult;

            const hasFDA = !!(fdaResult.fda_1571?.drug_name || fdaResult.drug_name);
            const hasProtocol = !!(protoData.screening_criteria?.length || protoData.inclusion_criteria?.length);

            const checklist = [
                { item: 'FDA Form 1571 (IND Application)', status: hasFDA ? 'complete' : 'pending' },
                { item: 'FDA Form 1572 (Investigator Statement)', status: hasFDA ? 'complete' : 'pending' },
                { item: 'Protocol Document', status: hasProtocol ? 'complete' : 'pending' },
                { item: "Investigator's Brochure", status: 'pending' },
                { item: 'Clinical Protocol with Amendments', status: hasProtocol ? 'complete' : 'pending' },
                { item: 'Informed Consent Form (ICF)', status: 'pending' },
                { item: 'IRB/IEC Approval Documentation', status: 'pending' },
                { item: 'GMP Certificates for Study Drug', status: 'pending' },
                { item: 'Chemistry, Manufacturing, and Controls (CMC)', status: 'pending' },
                { item: 'Nonclinical Study Reports', status: 'na' },
                { item: 'Statistical Analysis Plan (SAP)', status: 'pending' },
            ];

            const completeCount = checklist.filter(c => c.status === 'complete').length;
            const totalApplicable = checklist.filter(c => c.status !== 'na').length;
            const sections = [];
            if (hasFDA) sections.push('FDA Form 1571', 'FDA Form 1572', 'Cover Letter');
            if (hasProtocol) sections.push('Clinical Protocol', 'Eligibility Criteria Summary');

            setData({
                submission_package: {
                    type: 'IND',
                    sections_prepared: sections.length > 0 ? sections : ['Awaiting data for section preparation'],
                    checklist,
                    regulatory_references: [
                        '21 CFR 312.23 (IND Content and Format)',
                        '21 CFR 312.32 (IND Safety Reporting)',
                        'ICH E6(R2) (Good Clinical Practice)',
                    ],
                    completeness: totalApplicable > 0 ? completeCount / totalApplicable : 0,
                },
                compliance_status: completeCount > 3 ? 'needs_review' : 'incomplete',
                status: 'regulatory_prepared',
            });
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const pkg = data?.submission_package || {};
    const checklist = pkg.checklist || [];
    const sections = pkg.sections_prepared || [];
    const compliance = data?.compliance_status || '';
    const completeness = pkg.completeness;
    const completeCount = checklist.filter(c => c.status === 'complete').length;

    return (
        <PageShell
            title="Regulatory"
            subtitle="IND submission package, regulatory checklists, and compliance status"
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {compliance && <Chip icon={<VerifiedIcon sx={{ fontSize: 14 }} />} label={compliance.replace(/_/g, ' ')} size="small"
                        sx={{ bgcolor: compliance.includes('compliant') ? PALETTE.successBg : PALETTE.warningBg, color: compliance.includes('compliant') ? PALETTE.success : PALETTE.warning, fontWeight: 700, textTransform: 'capitalize' }} />}
                    <Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>
                </Box>
            }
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
                    <GavelIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No regulatory data available</Typography>
                </Paper>
            ) : (
                <Grid container spacing={2.5}>
                    {/* Completeness bar */}
                    {completeness != null && (
                        <Grid item xs={12}>
                            <Paper sx={{ p: 2.5 }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                                    <Typography variant="subtitle1" fontWeight={700}>Submission Readiness</Typography>
                                    <Typography variant="h5" fontWeight={700} sx={{ color: completeness > 0.7 ? PALETTE.success : PALETTE.warning }}>
                                        {(completeness * 100).toFixed(0)}%
                                    </Typography>
                                </Box>
                                <LinearProgress variant="determinate" value={completeness * 100}
                                    sx={{ height: 10, borderRadius: 5, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 5, bgcolor: completeness > 0.7 ? PALETTE.success : PALETTE.warning } }} />
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                                    {completeCount} of {checklist.length} checklist items complete
                                </Typography>
                            </Paper>
                        </Grid>
                    )}

                    {/* Checklist */}
                    {checklist.length > 0 && (
                        <Grid item xs={12} md={6}>
                            <Paper sx={{ p: 2.5, height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <GavelIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Regulatory Checklist</Typography>
                                </Box>
                                {checklist.map((item, i) => (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                        {item.status === 'complete' ? (
                                            <CheckCircleIcon sx={{ fontSize: 18, color: PALETTE.success }} />
                                        ) : (
                                            <HourglassEmptyIcon sx={{ fontSize: 18, color: PALETTE.warning }} />
                                        )}
                                        <Typography variant="body2" sx={{ flex: 1, fontSize: '0.85rem', textDecoration: item.status === 'complete' ? 'none' : 'none' }}>{item.item}</Typography>
                                        <Chip label={item.status} size="small" sx={{
                                            height: 20, fontSize: '0.65rem', fontWeight: 700,
                                            bgcolor: item.status === 'complete' ? PALETTE.successBg : PALETTE.warningBg,
                                            color: item.status === 'complete' ? PALETTE.success : PALETTE.warning,
                                        }} />
                                    </Box>
                                ))}
                            </Paper>
                        </Grid>
                    )}

                    {/* Sections Prepared */}
                    {sections.length > 0 && (
                        <Grid item xs={12} md={6}>
                            <Paper sx={{ p: 2.5, height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <DescriptionIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Prepared Sections</Typography>
                                </Box>
                                {sections.map((sec, i) => (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                        <Chip label={i + 1} size="small" sx={{ minWidth: 28, height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: PALETTE.infoBg, color: PALETTE.info }} />
                                        <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>{typeof sec === 'string' ? sec : sec.title || sec.section || JSON.stringify(sec)}</Typography>
                                    </Box>
                                ))}
                            </Paper>
                        </Grid>
                    )}

                    {/* Regulatory references */}
                    {pkg.regulatory_references && (
                        <Grid item xs={12}>
                            <Paper sx={{ p: 2, bgcolor: PALETTE.bgAlt }}>
                                <Typography variant="caption" fontWeight={700} color="text.secondary">REGULATORY REFERENCES</Typography>
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
                                    {(Array.isArray(pkg.regulatory_references) ? pkg.regulatory_references : [pkg.regulatory_references]).map((r, i) => (
                                        <Chip key={i} label={r} size="small" sx={{ fontSize: '0.7rem', bgcolor: PALETTE.infoBg, color: PALETTE.info }} />
                                    ))}
                                </Box>
                            </Paper>
                        </Grid>
                    )}
                </Grid>
            )}
        </PageShell>
    );
}
