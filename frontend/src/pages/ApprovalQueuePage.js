import React, { useState, useEffect } from 'react';
import { Grid, Typography, Box, Alert, Chip, Collapse, IconButton, Tabs, Tab, Table, TableHead, TableRow, TableCell, TableBody, TableContainer, Paper } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ScienceIcon from '@mui/icons-material/Science';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ApprovalGateCard from '../components/ApprovalGateCard';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

function TrialGroup({ trialId, gates, onResolve, defaultOpen }) {
    const [open, setOpen] = useState(defaultOpen);
    return (
        <Box sx={{ mb: 2 }}>
            <Box
                onClick={() => setOpen(!open)}
                sx={{
                    display: 'flex', alignItems: 'center', gap: 1, p: 1.5,
                    bgcolor: PALETTE.bgAlt, borderRadius: 1.5, cursor: 'pointer',
                    border: `1px solid ${PALETTE.border}`,
                    '&:hover': { bgcolor: PALETTE.borderLight },
                }}
            >
                <ScienceIcon sx={{ fontSize: 18, color: PALETTE.teal }} />
                <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
                    {trialId || 'Unknown Trial'}
                </Typography>
                <Chip label={`${gates.length} pending`} size="small"
                    sx={{ bgcolor: PALETTE.gate, color: '#fff', fontWeight: 700, fontSize: '0.65rem', height: 20 }} />
                <IconButton size="small" sx={{ p: 0.25 }}>
                    {open ? <ExpandLessIcon sx={{ fontSize: 18 }} /> : <ExpandMoreIcon sx={{ fontSize: 18 }} />}
                </IconButton>
            </Box>
            <Collapse in={open}>
                <Grid container spacing={2} sx={{ mt: 0.5 }}>
                    {gates.map(gate => (
                        <Grid item xs={12} md={6} lg={4} key={gate.id}>
                            <ApprovalGateCard gate={gate} onResolve={onResolve} />
                        </Grid>
                    ))}
                </Grid>
            </Collapse>
        </Box>
    );
}

function ResolvedGatesTable({ gates }) {
    if (!gates.length) {
        return (
            <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography variant="body1" color="text.secondary">No resolved gates yet</Typography>
            </Box>
        );
    }
    return (
        <TableContainer component={Paper} variant="outlined" sx={{ mt: 1 }}>
            <Table size="small">
                <TableHead>
                    <TableRow sx={{ bgcolor: PALETTE.bgAlt }}>
                        <TableCell sx={{ fontWeight: 700 }}>Gate #</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Trial</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Agent</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Confidence</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Resolved By</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Note</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Resolved At</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {gates.map(g => (
                        <TableRow key={g.id} hover>
                            <TableCell>{g.id}</TableCell>
                            <TableCell sx={{ fontSize: '0.75rem' }}>{g.trial_id}</TableCell>
                            <TableCell>{g.agent_name}</TableCell>
                            <TableCell>
                                <Chip
                                    icon={g.status === 'approved' ? <CheckCircleIcon /> : <CancelIcon />}
                                    label={g.status}
                                    size="small"
                                    color={g.status === 'approved' ? 'success' : 'error'}
                                    variant="outlined"
                                    sx={{ fontWeight: 600, fontSize: '0.7rem' }}
                                />
                            </TableCell>
                            <TableCell>{g.confidence ? `${(g.confidence * 100).toFixed(0)}%` : '—'}</TableCell>
                            <TableCell>{g.resolved_by || '—'}</TableCell>
                            <TableCell sx={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>
                                {g.resolution_note || '—'}
                            </TableCell>
                            <TableCell sx={{ fontSize: '0.75rem' }}>
                                {g.resolved_at ? new Date(g.resolved_at).toLocaleString() : '—'}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </TableContainer>
    );
}

export default function ApprovalQueuePage() {
    const [gates, setGates] = useState([]);
    const [historyGates, setHistoryGates] = useState([]);
    const [success, setSuccess] = useState('');
    const [tab, setTab] = useState(0);

    const fetchGates = async () => {
        try {
            const token = localStorage.getItem('agentictrial_token');
            const resp = await axios.get(`${API_BASE_URL}${API.gatesPending}`, { headers: { Authorization: `Bearer ${token}` } });
            setGates(resp.data.gates || []);
        } catch {}
    };

    const fetchHistory = async () => {
        try {
            const token = localStorage.getItem('agentictrial_token');
            const resp = await axios.get(`${API_BASE_URL}${API.gatesHistory}`, { headers: { Authorization: `Bearer ${token}` } });
            const all = resp.data.gates || [];
            setHistoryGates(all.filter(g => g.status !== 'pending'));
        } catch {}
    };

    useEffect(() => { fetchGates(); fetchHistory(); }, []);

    const handleResolve = async (data) => {
        try {
            const token = localStorage.getItem('agentictrial_token');
            await axios.post(`${API_BASE_URL}${API.gatesResolve}`, data, { headers: { Authorization: `Bearer ${token}` } });
            setSuccess(`Gate #${data.gate_id} ${data.approved ? 'approved' : 'rejected'} successfully`);
            fetchGates();
            fetchHistory();
            setTimeout(() => setSuccess(''), 3000);
        } catch {}
    };

    const grouped = {};
    gates.forEach(gate => {
        const tid = gate.trial_id || 'ungrouped';
        if (!grouped[tid]) grouped[tid] = [];
        grouped[tid].push(gate);
    });
    const trialIds = Object.keys(grouped);

    return (
        <PageShell
            title="Approval Queue"
            subtitle={<><ExplainableLabel term="Approval Gate">Human-in-the-loop gates</ExplainableLabel> requiring your review</>}
        >
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}

            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
                <Tab label={`Pending (${gates.length})`} />
                <Tab label={`History (${historyGates.length})`} />
            </Tabs>

            {tab === 0 && (
                gates.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 8 }}>
                        <Typography variant="h6" color="text.secondary">No pending approvals</Typography>
                        <Typography variant="body2" color="text.secondary" mt={1}>All agent decisions are either auto-executed or already reviewed.</Typography>
                    </Box>
                ) : (
                    <>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            {gates.length} pending gate{gates.length !== 1 ? 's' : ''} across {trialIds.length} trial{trialIds.length !== 1 ? 's' : ''}
                        </Typography>
                        {trialIds.map((tid, idx) => (
                            <TrialGroup
                                key={tid}
                                trialId={tid}
                                gates={grouped[tid]}
                                onResolve={handleResolve}
                                defaultOpen={idx === 0}
                            />
                        ))}
                    </>
                )
            )}

            {tab === 1 && <ResolvedGatesTable gates={historyGates} />}
        </PageShell>
    );
}
