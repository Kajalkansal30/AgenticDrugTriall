import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, IconButton, Tooltip, Alert,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import GavelIcon from '@mui/icons-material/Gavel';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function EnrollmentPage() {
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
            const raw = outputs.enrollment_agent || {};
            const result = raw.result?.result || raw.result || raw;

            if (result && (result.status || (result.enrollment_packets || []).length > 0)) {
                setData(result);
            } else {
                setData(null);
            }
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const packets = data?.enrollment_packets || [];
    const metrics = data?.metrics || {};

    return (
        <PageShell
            title="Enrollment"
            subtitle="eConsent management, visit scheduling, and enrollment tracking"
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
                    <HowToRegIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No enrollment data available</Typography>
                </Paper>
            ) : (
                <>
                    {/* Metrics */}
                    {Object.keys(metrics).length > 0 && (
                        <Grid container spacing={2} sx={{ mb: 2.5 }}>
                            {Object.entries(metrics).map(([key, val]) => (
                                <Grid item xs={6} md={3} key={key}>
                                    <Paper sx={{ p: 2, textAlign: 'center' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600}>{key.replace(/_/g, ' ').toUpperCase()}</Typography>
                                        <Typography variant="h5" fontWeight={700} sx={{ mt: 0.5 }}>{typeof val === 'number' ? val : String(val)}</Typography>
                                    </Paper>
                                </Grid>
                            ))}
                        </Grid>
                    )}

                    {/* Enrollment Packets */}
                    <Paper sx={{ p: 2.5, mb: 2.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <AssignmentTurnedInIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}>Enrollment Packets ({packets.length})</Typography>
                        </Box>
                        {packets.length > 0 ? (
                            <TableContainer>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Patient ID</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Consent Template</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Visit Date</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Notes</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Special Requirements</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {packets.map((pkt, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{pkt.patient_id}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{pkt.consent_template}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        <CalendarMonthIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                                        {pkt.proposed_visit_date || 'TBD'}
                                                    </Box>
                                                </TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{pkt.site_instructions || pkt.visit_type || '—'}</TableCell>
                                                <TableCell>
                                                    {(pkt.special_requirements || []).map((r, j) => (
                                                        <Chip key={j} label={r} size="small" sx={{ mr: 0.5, mb: 0.5, height: 20, fontSize: '0.65rem', bgcolor: PALETTE.warningBg, color: PALETTE.warning }} />
                                                    ))}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        ) : <Typography variant="body2" color="text.secondary">No enrollment packets generated yet.</Typography>}
                    </Paper>

                    {/* Compliance Notes */}
                    {data.compliance_notes && (
                        <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.infoBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                <GavelIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Compliance Notes</Typography>
                            </Box>
                            {typeof data.compliance_notes === 'string'
                                ? <Typography variant="body2">{data.compliance_notes}</Typography>
                                : Array.isArray(data.compliance_notes)
                                    ? data.compliance_notes.map((n, i) => <Alert key={i} severity="info" sx={{ mb: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>{n}</Alert>)
                                    : <Typography variant="body2">{JSON.stringify(data.compliance_notes)}</Typography>
                            }
                        </Paper>
                    )}
                </>
            )}
        </PageShell>
    );
}
