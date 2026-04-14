import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, LinearProgress, Select, MenuItem, FormControl, InputLabel,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, IconButton, Tooltip, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import BiotechIcon from '@mui/icons-material/Biotech';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ScienceIcon from '@mui/icons-material/Science';
import MedicationIcon from '@mui/icons-material/Medication';
import ShieldIcon from '@mui/icons-material/Shield';
import SpeedIcon from '@mui/icons-material/Speed';
import HubIcon from '@mui/icons-material/Hub';
import VerifiedIcon from '@mui/icons-material/Verified';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

const RISK_COLOR = { low: PALETTE.success, moderate: PALETTE.warning, high: PALETTE.error, unknown: PALETTE.slateMuted };
const RISK_BG = { low: PALETTE.successBg, moderate: PALETTE.warningBg, high: PALETTE.errorBg, unknown: PALETTE.bgAlt };

export default function InSilicoPage() {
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
            const raw = outputs.insilico_agent || {};
            const result = raw.result?.result || raw.result || raw;
            setData(result.status ? result : null);
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const ddi = data?.ddi_analysis || {};
    const tox = data?.toxicity_profile || {};
    const pkpd = data?.pkpd_estimates || {};
    const targets = data?.molecular_targets || [];
    const signals = data?.safety_signals || [];
    const umls = data?.umls_entities || {};
    const openfda = data?.openfda_data || {};
    const overallRisk = (data?.overall_risk || 'unknown').toLowerCase();

    return (
        <PageShell
            title="In-Silico Analysis"
            subtitle="DDI risk, toxicity prediction, PK/PD estimates, and molecular targets from UMLS + OpenFDA"
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {openfda?.label_found && <Chip icon={<VerifiedIcon sx={{ fontSize: 14 }} />} label="OpenFDA Label" size="small" sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700 }} />}
                    {(umls?.total || 0) > 0 && <Chip icon={<BiotechIcon sx={{ fontSize: 14 }} />} label={`${umls.total} UMLS Entities`} size="small" sx={{ bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />}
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
                    <ScienceIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No in-silico analysis data available</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Data appears after the InSilico agent completes.</Typography>
                </Paper>
            ) : (
                <Grid container spacing={2.5}>
                    {/* Overall Risk + Drug */}
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>DRUG</Typography>
                                <Typography variant="h6" fontWeight={700}>{data.drug_name || 'Unknown'}</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>OVERALL RISK</Typography>
                                <Chip label={overallRisk.toUpperCase()} sx={{ bgcolor: RISK_BG[overallRisk], color: RISK_COLOR[overallRisk], fontWeight: 700 }} />
                            </Box>
                            {openfda?.pharm_classes?.length > 0 && (
                                <Box>
                                    <Typography variant="caption" color="text.secondary" fontWeight={600}>PHARMACOLOGICAL CLASS</Typography>
                                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5 }}>
                                        {openfda.pharm_classes.map((c, i) => (
                                            <Chip key={i} label={c} size="small" sx={{ bgcolor: PALETTE.infoBg, color: PALETTE.info, fontSize: '0.7rem' }} />
                                        ))}
                                    </Box>
                                </Box>
                            )}
                        </Paper>
                    </Grid>

                    {/* DDI Analysis */}
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${RISK_COLOR[ddi.risk_level?.toLowerCase()] || PALETTE.border}22` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <MedicationIcon sx={{ color: PALETTE.error, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Drug-Drug Interactions</Typography>
                                {ddi.risk_level && <Chip label={ddi.risk_level} size="small" sx={{ ml: 'auto', bgcolor: RISK_BG[ddi.risk_level?.toLowerCase()], color: RISK_COLOR[ddi.risk_level?.toLowerCase()], fontWeight: 700 }} />}
                            </Box>
                            {(ddi.interactions || []).length > 0 ? (
                                <TableContainer>
                                    <Table size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Drug Pair</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Mechanism</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Risk</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {ddi.interactions.map((int, i) => (
                                                <TableRow key={i} hover>
                                                    <TableCell sx={{ fontSize: '0.8rem' }}>{(int.drug_pair || []).join(' + ')}</TableCell>
                                                    <TableCell sx={{ fontSize: '0.8rem' }}>{int.mechanism}</TableCell>
                                                    <TableCell><Chip label={int.risk || 'unknown'} size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600 }} /></TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            ) : <Typography variant="body2" color="text.secondary">No interactions identified.</Typography>}
                            {(ddi.prohibited_combinations || []).length > 0 && (
                                <Box sx={{ mt: 2 }}>
                                    <Typography variant="caption" fontWeight={700} color="error">PROHIBITED COMBINATIONS</Typography>
                                    {ddi.prohibited_combinations.map((c, i) => <Alert key={i} severity="error" sx={{ mt: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>{c}</Alert>)}
                                </Box>
                            )}
                        </Paper>
                    </Grid>

                    {/* Toxicity Profile */}
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, height: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <ShieldIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Toxicity Profile</Typography>
                                {tox.overall_risk && <Chip label={tox.overall_risk} size="small" sx={{ ml: 'auto', bgcolor: RISK_BG[tox.overall_risk?.toLowerCase()], color: RISK_COLOR[tox.overall_risk?.toLowerCase()], fontWeight: 700 }} />}
                            </Box>
                            {tox.risk_score != null && (
                                <Box sx={{ mb: 2 }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                                        <Typography variant="caption" fontWeight={600}>Risk Score</Typography>
                                        <Typography variant="caption" fontWeight={700}>{(tox.risk_score * 100).toFixed(0)}%</Typography>
                                    </Box>
                                    <LinearProgress variant="determinate" value={tox.risk_score * 100}
                                        sx={{ height: 8, borderRadius: 4, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 4, bgcolor: tox.risk_score > 0.6 ? PALETTE.error : tox.risk_score > 0.3 ? PALETTE.warning : PALETTE.success } }} />
                                </Box>
                            )}
                            {tox.lipinski_violations != null && (
                                <Typography variant="body2" sx={{ mb: 1.5 }}>Lipinski Violations: <strong>{tox.lipinski_violations}</strong> / 4</Typography>
                            )}
                            {(tox.risk_factors || []).length > 0 && (
                                <Box>
                                    <Typography variant="caption" fontWeight={700} color="text.secondary">RISK FACTORS</Typography>
                                    {tox.risk_factors.map((r, i) => (
                                        <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                                            <WarningAmberIcon sx={{ fontSize: 14, color: PALETTE.warning }} />
                                            <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>{r}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                            )}
                        </Paper>
                    </Grid>

                    {/* PK/PD Estimates */}
                    <Grid item xs={12} md={4}>
                        <Paper sx={{ p: 2.5, height: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <SpeedIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>PK/PD Estimates</Typography>
                            </Box>
                            {[
                                { label: 'Half-life', value: pkpd.half_life_hours ? `${pkpd.half_life_hours} hours` : 'N/A' },
                                { label: 'Bioavailability', value: pkpd.bioavailability || 'N/A' },
                                { label: 'Route', value: pkpd.route || 'N/A' },
                                { label: 'Dosing', value: pkpd.dosing_recommendation || 'N/A' },
                            ].map((item, i) => (
                                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 1, borderBottom: i < 3 ? `1px solid ${PALETTE.borderLight}` : 'none' }}>
                                    <Typography variant="body2" color="text.secondary" fontWeight={600}>{item.label}</Typography>
                                    <Typography variant="body2" fontWeight={600} sx={{ textAlign: 'right', maxWidth: '60%' }}>{item.value}</Typography>
                                </Box>
                            ))}
                        </Paper>
                    </Grid>

                    {/* Molecular Targets */}
                    <Grid item xs={12} md={8}>
                        <Paper sx={{ p: 2.5, height: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <HubIcon sx={{ color: PALETTE.agent, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Molecular Targets</Typography>
                                <Chip label={targets.length} size="small" sx={{ ml: 'auto', bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />
                            </Box>
                            {targets.length > 0 ? (
                                <TableContainer sx={{ maxHeight: 300 }}>
                                    <Table size="small" stickyHeader>
                                        <TableHead>
                                            <TableRow>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Target</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Mechanism</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Confidence</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>UMLS CUI</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {targets.map((t, i) => (
                                                <TableRow key={i} hover>
                                                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{t.target}</TableCell>
                                                    <TableCell sx={{ fontSize: '0.8rem' }}>{t.mechanism}</TableCell>
                                                    <TableCell><Chip label={t.confidence || 'N/A'} size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, bgcolor: t.confidence === 'high' ? PALETTE.successBg : PALETTE.warningBg, color: t.confidence === 'high' ? PALETTE.success : PALETTE.warning }} /></TableCell>
                                                    <TableCell sx={{ fontSize: '0.75rem', fontFamily: 'monospace' }}>{t.umls_cui || '-'}</TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            ) : <Typography variant="body2" color="text.secondary">No molecular targets identified.</Typography>}
                        </Paper>
                    </Grid>

                    {/* Safety Signals */}
                    {signals.length > 0 && (
                        <Grid item xs={12}>
                            <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.warningBorder}` }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                    <WarningAmberIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Safety Signals</Typography>
                                </Box>
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                    {signals.map((s, i) => <Chip key={i} label={s} sx={{ bgcolor: PALETTE.warningBg, color: PALETTE.warning, fontWeight: 600 }} />)}
                                </Box>
                            </Paper>
                        </Grid>
                    )}

                    {/* OpenFDA AE Frequency */}
                    {(openfda?.ae_frequency_top10 || []).length > 0 && (
                        <Grid item xs={12}>
                            <Paper sx={{ p: 2.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <VerifiedIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Real-World AE Frequency (OpenFDA FAERS)</Typography>
                                    <Chip label="FDA Data" size="small" sx={{ ml: 'auto', bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 700, fontSize: '0.7rem' }} />
                                </Box>
                                <TableContainer>
                                    <Table size="small">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Rank</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Adverse Reaction</TableCell>
                                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>FAERS Report Count</TableCell>
                                            </TableRow>
                                        </TableHead>
                                        <TableBody>
                                            {openfda.ae_frequency_top10.map((ae, i) => (
                                                <TableRow key={i} hover>
                                                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>#{i + 1}</TableCell>
                                                    <TableCell sx={{ fontSize: '0.8rem' }}>{ae.reaction}</TableCell>
                                                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{ae.count?.toLocaleString()}</TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </TableContainer>
                            </Paper>
                        </Grid>
                    )}
                </Grid>
            )}
        </PageShell>
    );
}
