import React, { useState, useEffect, useMemo } from 'react';
import {
    Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    Typography, Box, Chip, Button, Collapse, IconButton, Tooltip, Tabs, Tab,
} from '@mui/material';
import VerifiedIcon from '@mui/icons-material/Verified';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ScienceIcon from '@mui/icons-material/Science';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import WarningIcon from '@mui/icons-material/Warning';
import GavelIcon from '@mui/icons-material/Gavel';
import DrawIcon from '@mui/icons-material/Draw';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import EditIcon from '@mui/icons-material/Edit';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

const AGENT_META = {
    fda_extractor: { label: 'FDA Extractor', color: '#D32F2F', icon: PictureAsPdfIcon },
    protocol_designer: { label: 'Protocol Designer', color: '#1565C0', icon: ScienceIcon },
    insilico_agent: { label: 'In-Silico Analysis', color: '#6A1B9A', icon: MedicalServicesIcon },
    site_selector: { label: 'Site Selector', color: '#00838F', icon: SmartToyIcon },
    patient_matcher: { label: 'Patient Matcher', color: '#2E7D32', icon: PersonSearchIcon },
    enrollment_agent: { label: 'Enrollment', color: '#EF6C00', icon: SmartToyIcon },
    safety_monitor: { label: 'Safety Monitor', color: '#C62828', icon: WarningIcon },
    data_quality_agent: { label: 'Data Quality', color: '#4527A0', icon: SmartToyIcon },
    analytics_agent: { label: 'Analytics', color: '#00695C', icon: SmartToyIcon },
    regulatory_agent: { label: 'Regulatory', color: '#AD1457', icon: SmartToyIcon },
    recruitment_agent: { label: 'Recruitment', color: '#0277BD', icon: SmartToyIcon },
    dsmb_agent: { label: 'DSMB', color: '#5D4037', icon: SmartToyIcon },
    tmf_agent: { label: 'TMF', color: '#455A64', icon: SmartToyIcon },
    postmarket_agent: { label: 'Post-Market', color: '#FF6F00', icon: SmartToyIcon },
    governance_agent: { label: 'Governance', color: '#37474F', icon: SmartToyIcon },
};

const ACTION_STYLE = {
    auto_execute: { bg: PALETTE.successBg, color: PALETTE.success },
    recommend: { bg: PALETTE.warningBg, color: PALETTE.warning },
    defer: { bg: PALETTE.infoBg, color: PALETTE.info },
    escalate: { bg: PALETTE.errorBg, color: PALETTE.error },
    gate_approved: { bg: PALETTE.successBg, color: PALETTE.success },
    gate_rejected: { bg: PALETTE.errorBg || '#FDEDED', color: PALETTE.error || '#D32F2F' },
    gate_created: { bg: PALETTE.infoBg, color: PALETTE.info },
    fda_forms_signed: { bg: '#E8F5E9', color: '#2E7D32' },
    protocol_uploaded: { bg: '#E3F2FD', color: '#1565C0' },
    fda_fields_edited: { bg: PALETTE.warningBg, color: PALETTE.warning },
};

const HUMAN_ACTION_ICONS = {
    gate_approved: GavelIcon,
    gate_rejected: GavelIcon,
    gate_created: GavelIcon,
    fda_forms_signed: DrawIcon,
    protocol_uploaded: UploadFileIcon,
    fda_fields_edited: EditIcon,
};

function formatDuration(ms) {
    if (!ms && ms !== 0) return '—';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
}

function DecisionRow({ log }) {
    const [expanded, setExpanded] = useState(false);
    const meta = AGENT_META[log.agent_name] || { label: log.agent_name?.replace(/_/g, ' ') || '?', color: '#666', icon: SmartToyIcon };
    const IconComp = meta.icon;
    const actStyle = ACTION_STYLE[log.action] || {};
    const reasoningPreview = (log.reasoning || '').slice(0, 120);

    return (
        <>
            <TableRow hover sx={{ cursor: 'pointer', '& td': { borderBottom: expanded ? 'none' : undefined } }}
                onClick={() => setExpanded(!expanded)}>
                <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <IconComp sx={{ fontSize: 18, color: meta.color }} />
                        <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8rem', color: meta.color }}>
                            {meta.label}
                        </Typography>
                    </Box>
                </TableCell>
                <TableCell>
                    <Chip label={`${((log.confidence || 0) * 100).toFixed(0)}%`} size="small"
                        sx={{
                            bgcolor: (log.confidence || 0) >= 0.9 ? PALETTE.successBg : (log.confidence || 0) >= 0.5 ? PALETTE.warningBg : PALETTE.errorBg,
                            color: (log.confidence || 0) >= 0.9 ? PALETTE.success : (log.confidence || 0) >= 0.5 ? PALETTE.warning : PALETTE.error,
                            fontWeight: 700, fontSize: '0.65rem', height: 20,
                        }} />
                </TableCell>
                <TableCell>
                    {log.action && (
                        <Chip label={log.action.replace(/_/g, ' ')} size="small"
                            sx={{ bgcolor: actStyle.bg, color: actStyle.color, fontWeight: 700, fontSize: '0.65rem', height: 20 }} />
                    )}
                </TableCell>
                <TableCell>
                    <Typography variant="caption" fontWeight={600}>{formatDuration(log.duration_ms)}</Typography>
                </TableCell>
                <TableCell>
                    <Typography variant="caption">{log.created_at ? new Date(log.created_at).toLocaleString() : '—'}</Typography>
                </TableCell>
                <TableCell sx={{ width: 32 }}>
                    <IconButton size="small">
                        {expanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                    </IconButton>
                </TableCell>
            </TableRow>
            {expanded && (
                <TableRow>
                    <TableCell colSpan={6} sx={{ py: 0, bgcolor: 'rgba(0,0,0,0.015)' }}>
                        <Collapse in={expanded} timeout="auto" unmountOnExit>
                            <Box sx={{ p: 2 }}>
                                {log.reasoning && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 0.5, display: 'block' }}>
                                            Reasoning
                                        </Typography>
                                        <Typography variant="body2" sx={{ fontSize: '0.82rem', lineHeight: 1.6, whiteSpace: 'pre-wrap', maxHeight: 300, overflow: 'auto' }}>
                                            {log.reasoning}
                                        </Typography>
                                    </Box>
                                )}
                                {log.output_data && (
                                    <Box>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 0.5, display: 'block' }}>
                                            Output Data
                                        </Typography>
                                        <Box sx={{ p: 1.5, bgcolor: 'rgba(0,0,0,0.02)', borderRadius: 1, maxHeight: 250, overflow: 'auto' }}>
                                            <pre style={{ fontSize: '0.7rem', margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#475569', fontFamily: '"Fira Code", monospace' }}>
                                                {JSON.stringify(log.output_data, null, 2).slice(0, 3000)}
                                            </pre>
                                        </Box>
                                    </Box>
                                )}
                                {!log.reasoning && !log.output_data && (
                                    <Typography variant="body2" color="text.secondary">No detailed data available for this decision.</Typography>
                                )}
                            </Box>
                        </Collapse>
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

function TrialGroup({ trialId, logs, defaultExpanded }) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const totalDuration = logs.reduce((sum, l) => sum + (l.duration_ms || 0), 0);
    const avgConf = logs.length > 0 ? logs.reduce((sum, l) => sum + (l.confidence || 0), 0) / logs.length : 0;
    const actions = {};
    logs.forEach(l => { actions[l.action] = (actions[l.action] || 0) + 1; });

    return (
        <Paper sx={{ mb: 2, overflow: 'hidden' }}>
            <Box
                onClick={() => setExpanded(!expanded)}
                sx={{
                    display: 'flex', alignItems: 'center', gap: 2, p: 2, cursor: 'pointer',
                    bgcolor: expanded ? 'rgba(13,148,136,0.04)' : 'transparent',
                    '&:hover': { bgcolor: 'rgba(13,148,136,0.06)' },
                    borderBottom: expanded ? `1px solid ${PALETTE.borderLight}` : 'none',
                }}
            >
                <ScienceIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                <Box sx={{ flex: 1 }}>
                    <Typography variant="body2" fontWeight={700}>{trialId}</Typography>
                    <Typography variant="caption" color="text.secondary">
                        {logs.length} agent decisions · {formatDuration(totalDuration)} total · avg confidence {(avgConf * 100).toFixed(0)}%
                    </Typography>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                    {Object.entries(actions).map(([action, count]) => {
                        const s = ACTION_STYLE[action] || {};
                        return (
                            <Chip key={action} label={`${count} ${action.replace(/_/g, ' ')}`} size="small"
                                sx={{ fontSize: '0.6rem', fontWeight: 700, height: 20, bgcolor: s.bg || PALETTE.bgAlt, color: s.color || '#666' }} />
                        );
                    })}
                </Box>
                <IconButton size="small">
                    {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                </IconButton>
            </Box>
            <Collapse in={expanded}>
                <TableContainer>
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Agent</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Confidence</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Action</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Duration</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Timestamp</TableCell>
                                <TableCell sx={{ width: 32 }} />
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {logs.map((log) => (
                                <DecisionRow key={log.id} log={log} />
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Collapse>
        </Paper>
    );
}

function HumanActivityTable({ entries }) {
    if (!entries.length) {
        return (
            <Paper sx={{ p: 4, textAlign: 'center' }}>
                <Typography color="text.secondary">No human activity logged yet</Typography>
            </Paper>
        );
    }
    return (
        <TableContainer component={Paper} variant="outlined">
            <Table size="small">
                <TableHead>
                    <TableRow sx={{ bgcolor: PALETTE.bgAlt }}>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Action</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Actor</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Target</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Details</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Status</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Timestamp</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {entries.map((e) => {
                        const IconComp = HUMAN_ACTION_ICONS[e.action] || GavelIcon;
                        const actStyle = ACTION_STYLE[e.action] || {};
                        const details = e.details || {};
                        const detailStr = details.trial_id
                            ? `Trial: ${details.trial_id}${details.note ? ` | ${details.note.slice(0, 60)}` : ''}${details.agent_name ? ` | Agent: ${details.agent_name}` : ''}`
                            : JSON.stringify(details).slice(0, 120);
                        return (
                            <TableRow key={e.id} hover>
                                <TableCell>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <IconComp sx={{ fontSize: 16, color: actStyle.color || '#666' }} />
                                        <Chip label={e.action?.replace(/_/g, ' ')} size="small"
                                            sx={{ bgcolor: actStyle.bg, color: actStyle.color, fontWeight: 700, fontSize: '0.6rem', height: 18 }} />
                                    </Box>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8rem' }}>{e.agent}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="caption">{e.target_type}:{e.target_id}</Typography>
                                </TableCell>
                                <TableCell sx={{ maxWidth: 250, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    <Tooltip title={detailStr}><Typography variant="caption">{detailStr}</Typography></Tooltip>
                                </TableCell>
                                <TableCell>
                                    <Chip label={e.status} size="small"
                                        sx={{ fontWeight: 600, fontSize: '0.6rem', height: 18,
                                            bgcolor: e.status === 'success' ? PALETTE.successBg : PALETTE.errorBg,
                                            color: e.status === 'success' ? PALETTE.success : PALETTE.error }} />
                                </TableCell>
                                <TableCell>
                                    <Typography variant="caption">{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</Typography>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </TableContainer>
    );
}

export default function AuditTrailPage() {
    const [logs, setLogs] = useState([]);
    const [auditEntries, setAuditEntries] = useState([]);
    const [integrity, setIntegrity] = useState(null);
    const [tab, setTab] = useState(0);

    useEffect(() => {
        const token = localStorage.getItem('agentictrial_token');
        const headers = { Authorization: `Bearer ${token}` };
        axios.get(`${API_BASE_URL}${API.auditDecisions}`, { headers }).then((r) => setLogs(r.data.decisions || [])).catch(() => {});
        axios.get(`${API_BASE_URL}${API.auditLogs}`, { headers }).then((r) => {
            const entries = r.data.logs || r.data.entries || r.data || [];
            const humanActions = Array.isArray(entries)
                ? entries.filter(e => ['gate_approved', 'gate_rejected', 'gate_created', 'fda_forms_signed', 'protocol_uploaded', 'fda_fields_edited'].includes(e.action))
                : [];
            setAuditEntries(humanActions);
        }).catch(() => {});
    }, []);

    const verifyIntegrity = async () => {
        try {
            const token = localStorage.getItem('agentictrial_token');
            const resp = await axios.get(`${API_BASE_URL}${API.auditVerify}`, { headers: { Authorization: `Bearer ${token}` } });
            setIntegrity(resp.data);
        } catch {}
    };

    const groupedByTrial = useMemo(() => {
        const groups = {};
        logs.forEach(log => {
            const tid = log.trial_id || log.target_id || 'Unknown';
            if (!groups[tid]) groups[tid] = [];
            groups[tid].push(log);
        });
        return Object.entries(groups).sort((a, b) => {
            const aTime = a[1][0]?.created_at || '';
            const bTime = b[1][0]?.created_at || '';
            return bTime.localeCompare(aTime);
        });
    }, [logs]);

    return (
        <PageShell
            title="Audit Trail"
            subtitle={<>Tamper-evident <ExplainableLabel term="ALCOA+">ALCOA+</ExplainableLabel> compliant decision & activity log</>}
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    <Typography variant="caption" color="text.secondary">{logs.length} decisions · {auditEntries.length} actions</Typography>
                    <Button variant="outlined" startIcon={<VerifiedIcon />} onClick={verifyIntegrity} size="small">
                        Verify Integrity
                    </Button>
                </Box>
            }
        >
            {integrity && (
                <Box sx={{ mb: 2, p: 2, bgcolor: integrity.integrity_intact ? PALETTE.successBg : PALETTE.errorBg, borderRadius: 2, border: `1px solid ${integrity.integrity_intact ? PALETTE.successBorder : PALETTE.errorBorder}` }}>
                    <Typography variant="subtitle2" fontWeight={700} color={integrity.integrity_intact ? PALETTE.success : PALETTE.error}>
                        {integrity.integrity_intact ? 'Chain integrity verified' : 'Chain integrity BROKEN'} — {integrity.total_checked} entries checked
                    </Typography>
                </Box>
            )}

            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
                <Tab label={`Agent Decisions (${logs.length})`} />
                <Tab label={`Human Activity (${auditEntries.length})`} />
            </Tabs>

            {tab === 0 && (
                groupedByTrial.length === 0 ? (
                    <Paper sx={{ p: 4, textAlign: 'center' }}>
                        <Typography color="text.secondary">No agent decisions logged yet</Typography>
                    </Paper>
                ) : (
                    groupedByTrial.map(([trialId, trialLogs], i) => (
                        <TrialGroup key={trialId} trialId={trialId} logs={trialLogs} defaultExpanded={i === 0} />
                    ))
                )
            )}

            {tab === 1 && <HumanActivityTable entries={auditEntries} />}
        </PageShell>
    );
}
