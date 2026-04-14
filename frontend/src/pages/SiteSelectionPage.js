import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, IconButton, Tooltip, Alert, LinearProgress,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import PublicIcon from '@mui/icons-material/Public';
import PersonIcon from '@mui/icons-material/Person';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import InfoIcon from '@mui/icons-material/Info';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function SiteSelectionPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchTrials = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API_BASE_URL}${API.trials}`, { headers });
            const list = res.data.trials || [];
            setTrials(list);
            if (list.length > 0 && !selectedTrial) setSelectedTrial(list.find(t => t.pipeline_status === 'complete') || list[0]);
        } catch (e) { console.error(e); }
        setLoading(false);
    };

    const fetchData = async (trialId) => {
        try {
            const [trialRes, stateRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
            ]);
            const outputs = trialRes?.data?.pipeline_state?.agent_outputs || stateRes?.data?.agent_outputs || {};
            const raw = outputs.site_selector || {};
            const result = raw.result?.result || raw.result || raw;
            setData((result.status || result.sites || result.message || result.site_criteria) ? result : null);
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const sites = data?.sites || [];
    const dataSource = data?.data_source || '';

    return (
        <PageShell
            title="Site Selection"
            subtitle="Investigator sites ranked by ClinicalTrials.gov data and protocol fit"
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {dataSource === 'clinicaltrials_gov' && <Chip icon={<PublicIcon sx={{ fontSize: 14 }} />} label="ClinicalTrials.gov" size="small" sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700 }} />}
                    <Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>
                </Box>
            }
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2.5, minWidth: 360 }}>
                    <InputLabel>Select Trial</InputLabel>
                    <Select value={selectedTrial?.trial_id || ''} label="Select Trial"
                        onChange={(e) => setSelectedTrial(trials.find(t => t.trial_id === e.target.value) || null)}>
                        {trials.map((t) => (
                            <MenuItem key={t.id} value={t.trial_id}>
                                {t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            {!data ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <LocationOnIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No site selection data available</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Data appears after the Site Selector agent completes.</Typography>
                </Paper>
            ) : data.status === 'awaiting_data' || data.status === 'criteria_only' ? (
                <Box>
                    <Alert severity="info" sx={{ mb: 2 }}>
                        {data.message || 'No registered sites found. Criteria-based recommendations provided.'}
                        {data.data_source && (
                            <Typography variant="caption" display="block" sx={{ mt: 0.5, opacity: 0.8 }}>
                                Source: {data.data_source}
                            </Typography>
                        )}
                    </Alert>
                    {data.site_criteria && (
                        <Paper sx={{ p: 2.5, mb: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.5 }}>Site Selection Criteria</Typography>
                            <Grid container spacing={2}>
                                {data.site_criteria.therapeutic_expertise && (
                                    <Grid item xs={12} md={6}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">THERAPEUTIC EXPERTISE</Typography>
                                        <Typography variant="body2" sx={{ mt: 0.5 }}>
                                            {Array.isArray(data.site_criteria.therapeutic_expertise)
                                                ? data.site_criteria.therapeutic_expertise.join(', ')
                                                : String(data.site_criteria.therapeutic_expertise)}
                                        </Typography>
                                    </Grid>
                                )}
                                {data.site_criteria.geographic_regions && (
                                    <Grid item xs={12} md={6}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">GEOGRAPHIC REGIONS</Typography>
                                        <Typography variant="body2" sx={{ mt: 0.5 }}>
                                            {Array.isArray(data.site_criteria.geographic_regions)
                                                ? data.site_criteria.geographic_regions.join(', ')
                                                : String(data.site_criteria.geographic_regions)}
                                        </Typography>
                                    </Grid>
                                )}
                                {data.site_criteria.minimum_patient_pool && (
                                    <Grid item xs={12} md={6}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">MINIMUM PATIENT POOL</Typography>
                                        <Typography variant="body2" sx={{ mt: 0.5 }}>{data.site_criteria.minimum_patient_pool}</Typography>
                                    </Grid>
                                )}
                                {data.site_criteria.required_capabilities && (
                                    <Grid item xs={12} md={6}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">REQUIRED CAPABILITIES</Typography>
                                        <Typography variant="body2" sx={{ mt: 0.5 }}>
                                            {Array.isArray(data.site_criteria.required_capabilities)
                                                ? data.site_criteria.required_capabilities.join(', ')
                                                : String(data.site_criteria.required_capabilities)}
                                        </Typography>
                                    </Grid>
                                )}
                            </Grid>
                        </Paper>
                    )}
                    {data.selection_rationale && (
                        <Paper sx={{ p: 2, bgcolor: PALETTE.bgAlt }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">SELECTION RATIONALE</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{data.selection_rationale}</Typography>
                        </Paper>
                    )}
                </Box>
            ) : (
                <>
                    <Paper sx={{ p: 2.5, mb: 2.5, display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                        <Box>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>SITES EVALUATED</Typography>
                            <Typography variant="h5" fontWeight={700}>{data.total_evaluated || sites.length}</Typography>
                        </Box>
                        <Box>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>RECOMMENDED</Typography>
                            <Typography variant="h5" fontWeight={700} color="success.main">{sites.length}</Typography>
                        </Box>
                        {data.geographic_coverage && (
                            <Box sx={{ flex: 1, minWidth: 200 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>GEOGRAPHIC COVERAGE</Typography>
                                <Typography variant="body2">{data.geographic_coverage}</Typography>
                            </Box>
                        )}
                    </Paper>

                    {sites.map((site, i) => (
                        <Paper key={i} sx={{ p: 2.5, mb: 1.5, border: `1px solid ${i === 0 ? PALETTE.tealBorder : PALETTE.border}`, position: 'relative', overflow: 'hidden' }}>
                            {i === 0 && <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, bgcolor: PALETTE.teal }} />}
                            <Grid container spacing={2} alignItems="center">
                                <Grid item xs={12} md={5}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                        <Chip label={`#${site.rank || i + 1}`} sx={{ bgcolor: i === 0 ? PALETTE.tealBg : PALETTE.bgAlt, color: i === 0 ? PALETTE.teal : PALETTE.slate, fontWeight: 700, minWidth: 40 }} />
                                        <Box>
                                            <Typography variant="subtitle1" fontWeight={700}>{site.site_name || site.facility}</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                <LocationOnIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                                <Typography variant="body2" color="text.secondary">{site.location}</Typography>
                                            </Box>
                                        </Box>
                                    </Box>
                                </Grid>
                                <Grid item xs={6} md={2}>
                                    {site.investigator && (
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <PersonIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{site.investigator}</Typography>
                                        </Box>
                                    )}
                                </Grid>
                                <Grid item xs={6} md={2}>
                                    {site.fit_score != null && (
                                        <Box>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>FIT SCORE</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.3 }}>
                                                <LinearProgress variant="determinate" value={site.fit_score * 100}
                                                    sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 3, bgcolor: site.fit_score > 0.7 ? PALETTE.success : PALETTE.warning } }} />
                                                <Typography variant="caption" fontWeight={700}>{(site.fit_score * 100).toFixed(0)}%</Typography>
                                            </Box>
                                        </Box>
                                    )}
                                </Grid>
                                <Grid item xs={12} md={3}>
                                    {site.registration_status && <Chip label={site.registration_status} size="small" sx={{ mr: 0.5, bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 600, fontSize: '0.7rem' }} />}
                                    {site.estimated_enrollment_rate && <Chip label={site.estimated_enrollment_rate} size="small" sx={{ bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 600, fontSize: '0.7rem' }} />}
                                </Grid>
                                {((site.strengths || []).length > 0 || (site.risks || []).length > 0) && (
                                    <Grid item xs={12}>
                                        <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', mt: 0.5 }}>
                                            {(site.strengths || []).length > 0 && (
                                                <Box sx={{ flex: 1, minWidth: 200 }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.success }}>STRENGTHS</Typography>
                                                    {site.strengths.map((s, j) => (
                                                        <Box key={j} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                            <CheckCircleIcon sx={{ fontSize: 12, color: PALETTE.success }} />
                                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{s}</Typography>
                                                        </Box>
                                                    ))}
                                                </Box>
                                            )}
                                            {(site.risks || []).length > 0 && (
                                                <Box sx={{ flex: 1, minWidth: 200 }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.warning }}>RISKS</Typography>
                                                    {site.risks.map((r, j) => (
                                                        <Box key={j} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                            <InfoIcon sx={{ fontSize: 12, color: PALETTE.warning }} />
                                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{r}</Typography>
                                                        </Box>
                                                    ))}
                                                </Box>
                                            )}
                                        </Box>
                                    </Grid>
                                )}
                            </Grid>
                        </Paper>
                    ))}

                    {data.selection_rationale && (
                        <Paper sx={{ p: 2, mt: 1, bgcolor: PALETTE.bgAlt }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">SELECTION RATIONALE</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{data.selection_rationale}</Typography>
                        </Paper>
                    )}
                </>
            )}
        </PageShell>
    );
}
