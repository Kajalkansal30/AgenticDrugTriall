import React, { useState, useEffect, useMemo } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    IconButton, Tooltip, LinearProgress, TextField, InputAdornment,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import FolderIcon from '@mui/icons-material/Folder';
import DescriptionIcon from '@mui/icons-material/Description';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import SearchIcon from '@mui/icons-material/Search';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function TMFPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [data, setData] = useState(null);
    const [search, setSearch] = useState('');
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
            const raw = outputs.tmf_agent || {};
            const result = raw.result?.result || raw.result || raw;
            setData(result.status ? result : null);
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const indexed = data?.indexed || [];
    const missing = data?.missing || [];
    const completeness = data?.completeness;
    const filedCount = data?.filed_count || 0;
    const totalDocs = data?.total_documents || indexed.length;

    const byZone = useMemo(() => {
        const zones = {};
        indexed.forEach(doc => {
            const zone = doc.tmf_zone || 'Unclassified';
            if (!zones[zone]) zones[zone] = [];
            zones[zone].push(doc);
        });
        return zones;
    }, [indexed]);

    const filteredIndexed = useMemo(() => {
        if (!search) return indexed;
        const q = search.toLowerCase();
        return indexed.filter(d => (d.document_name || '').toLowerCase().includes(q) || (d.tmf_zone || '').toLowerCase().includes(q));
    }, [indexed, search]);

    return (
        <PageShell
            title="Trial Master File"
            subtitle="TMF document index by DIA Reference Model zone classification"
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
                    <FolderIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No TMF data available</Typography>
                </Paper>
            ) : (
                <>
                    {/* Summary */}
                    <Paper sx={{ p: 2.5, mb: 2.5 }}>
                        <Grid container spacing={2} alignItems="center">
                            <Grid item xs={12} md={4}>
                                <Typography variant="subtitle1" fontWeight={700}>TMF Completeness</Typography>
                                {completeness != null && (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                                        <LinearProgress variant="determinate" value={completeness * 100}
                                            sx={{ flex: 1, height: 10, borderRadius: 5, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 5, bgcolor: completeness > 0.7 ? PALETTE.success : PALETTE.warning } }} />
                                        <Typography variant="h6" fontWeight={700} sx={{ color: completeness > 0.7 ? PALETTE.success : PALETTE.warning }}>
                                            {(completeness * 100).toFixed(0)}%
                                        </Typography>
                                    </Box>
                                )}
                            </Grid>
                            <Grid item xs={4} md={2} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>TOTAL DOCS</Typography>
                                <Typography variant="h5" fontWeight={700}>{totalDocs}</Typography>
                            </Grid>
                            <Grid item xs={4} md={2} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>FILED</Typography>
                                <Typography variant="h5" fontWeight={700} color="success.main">{filedCount}</Typography>
                            </Grid>
                            <Grid item xs={4} md={2} sx={{ textAlign: 'center' }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>MISSING</Typography>
                                <Typography variant="h5" fontWeight={700} color="error.main">{missing.length || (totalDocs - filedCount)}</Typography>
                            </Grid>
                            <Grid item xs={12} md={2}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>ZONES</Typography>
                                <Typography variant="h5" fontWeight={700}>{Object.keys(byZone).length}</Typography>
                            </Grid>
                        </Grid>
                    </Paper>

                    {/* Missing Documents */}
                    {missing.length > 0 && (
                        <Paper sx={{ p: 2.5, mb: 2, border: `1px solid ${PALETTE.warningBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                <ErrorOutlineIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.warning }}>Missing Documents ({missing.length})</Typography>
                            </Box>
                            {missing.map((doc, i) => (
                                <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.8, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                    <ErrorOutlineIcon sx={{ fontSize: 14, color: PALETTE.error }} />
                                    <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>{typeof doc === 'string' ? doc : doc.document_name || JSON.stringify(doc)}</Typography>
                                </Box>
                            ))}
                        </Paper>
                    )}

                    {data?.message && (
                        <Paper sx={{ p: 2, mb: 2, bgcolor: PALETTE.bgAlt }}>
                            <Typography variant="body2" color="text.secondary">{data.message}</Typography>
                        </Paper>
                    )}

                    {indexed.length > 0 && (
                        <TextField size="small" fullWidth placeholder="Search documents..." value={search} onChange={(e) => setSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: PALETTE.slateMuted }} /></InputAdornment> }}
                            sx={{ mb: 2 }} />
                    )}

                    {/* Documents Table */}
                    {indexed.length > 0 && <Paper sx={{ overflow: 'hidden' }}>
                        <TableContainer sx={{ maxHeight: 500 }}>
                            <Table size="small" stickyHeader>
                                <TableHead>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Document</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>TMF Zone</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Artifact</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Version</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Status</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {filteredIndexed.map((doc, i) => (
                                        <TableRow key={i} hover>
                                            <TableCell>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <DescriptionIcon sx={{ fontSize: 16, color: doc.status === 'filed' ? PALETTE.success : PALETTE.slateMuted }} />
                                                    <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{doc.document_name}</Typography>
                                                </Box>
                                            </TableCell>
                                            <TableCell><Chip label={doc.tmf_zone || 'N/A'} size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, bgcolor: PALETTE.infoBg, color: PALETTE.info }} /></TableCell>
                                            <TableCell sx={{ fontSize: '0.75rem' }}>{doc.tmf_artifact || '-'}</TableCell>
                                            <TableCell sx={{ fontSize: '0.75rem' }}>{doc.version || '-'}</TableCell>
                                            <TableCell>
                                                <Chip
                                                    icon={doc.status === 'filed' ? <CheckCircleIcon sx={{ fontSize: 12 }} /> : <ErrorOutlineIcon sx={{ fontSize: 12 }} />}
                                                    label={doc.status || 'unknown'} size="small"
                                                    sx={{
                                                        height: 22, fontSize: '0.65rem', fontWeight: 700,
                                                        bgcolor: doc.status === 'filed' ? PALETTE.successBg : PALETTE.errorBg,
                                                        color: doc.status === 'filed' ? PALETTE.success : PALETTE.error,
                                                    }}
                                                />
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    </Paper>}
                </>
            )}
        </PageShell>
    );
}
