import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    Box, Paper, Typography, Grid, Chip, CircularProgress, IconButton, Tooltip, Alert,
    Button, Collapse, Tabs, Tab, TextField,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import RefreshIcon from '@mui/icons-material/Refresh';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import LoopIcon from '@mui/icons-material/Loop';
import ScienceIcon from '@mui/icons-material/Science';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import ShieldIcon from '@mui/icons-material/Shield';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import WarningIcon from '@mui/icons-material/Warning';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import VisibilityIcon from '@mui/icons-material/Visibility';
import DescriptionIcon from '@mui/icons-material/Description';
import ReplayIcon from '@mui/icons-material/Replay';
import GppGoodIcon from '@mui/icons-material/GppGood';
import BlockIcon from '@mui/icons-material/Block';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import TimelineIcon from '@mui/icons-material/Timeline';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import DrawIcon from '@mui/icons-material/Draw';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import LockIcon from '@mui/icons-material/Lock';
import LinearProgress from '@mui/material/LinearProgress';
import SignatureModal from '../components/SignatureModal';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PipelineStepper from '../components/PipelineStepper';
import ExplainableLabel from '../components/ExplainableLabel';
import useSSE from '../hooks/useSSE';
import PALETTE from '../constants/colors';
import normalizePhase from '../utils/normalizePhase';

const AGENT_LABELS = {
    fda_extractor: { label: 'FDA Extractor', color: '#D32F2F', icon: PictureAsPdfIcon },
    protocol_designer: { label: 'Protocol Designer', color: '#1565C0', icon: ScienceIcon },
    insilico_agent: { label: 'In-Silico Analysis', color: '#6A1B9A', icon: MedicalServicesIcon },
    site_selector: { label: 'Site Selector', color: '#00838F', icon: SmartToyIcon },
    patient_matcher: { label: 'Patient Matcher', color: '#2E7D32', icon: PersonSearchIcon },
    enrollment_agent: { label: 'Enrollment', color: '#EF6C00', icon: SmartToyIcon },
    safety_monitor: { label: 'Safety Monitor', color: '#C62828', icon: WarningIcon },
    data_quality_agent: { label: 'Data Quality', color: '#4527A0', icon: SmartToyIcon },
    governance_agent: { label: 'Governance', color: '#37474F', icon: SmartToyIcon },
    analytics_agent: { label: 'Analytics', color: '#00695C', icon: SmartToyIcon },
    regulatory_agent: { label: 'Regulatory', color: '#AD1457', icon: SmartToyIcon },
    postmarket_agent: { label: 'Post-Market', color: '#FF6F00', icon: SmartToyIcon },
    recruitment_agent: { label: 'Recruitment', color: '#0277BD', icon: SmartToyIcon },
    dsmb_agent: { label: 'DSMB', color: '#5D4037', icon: SmartToyIcon },
    tmf_agent: { label: 'TMF', color: '#455A64', icon: SmartToyIcon },
};

const ACTION_COLORS = {
    auto_execute: { bg: PALETTE.successBg, color: PALETTE.success, border: PALETTE.successBorder },
    recommend: { bg: PALETTE.warningBg, color: PALETTE.warning, border: PALETTE.warningBorder },
    defer: { bg: PALETTE.infoBg, color: PALETTE.info, border: PALETTE.infoBorder },
    escalate: { bg: PALETTE.errorBg, color: PALETTE.error, border: PALETTE.errorBorder },
};

const ALWAYS_GATE_EVENTS = ['patients.matched', 'enrollment.initiated', 'regulatory.prepared', 'dsmb.interim'];

function summarizeActivityEvent(eventType, parsed, agentKey) {
    const r = parsed.result?.result || parsed.result || {};
    try {
        switch (eventType) {
            case 'protocol.uploaded': {
                const fn = parsed.filename || parsed.pdf_path?.split('/').pop() || '';
                return `Protocol PDF uploaded: ${fn}`;
            }
            case 'fda.extracted': {
                const f1 = r.fda_1571 || parsed.fda_1571 || {};
                const f2 = r.fda_1572 || parsed.fda_1572 || {};
                const drug = f1.drug_name || f2.drug_name || '';
                const cnt = Object.values(f1).filter(Boolean).length + Object.values(f2).filter(Boolean).length;
                return `FDA forms filled: ${drug ? drug.slice(0, 60) : 'N/A'} — ${cnt} fields extracted for 1571/1572`;
            }
            case 'protocol.analyzed': {
                const pd = r.protocol_data || r;
                const sc = pd.screening_criteria?.length || 0;
                const ic = pd.inclusion_criteria?.length || 0;
                const ec = pd.exclusion_criteria?.length || 0;
                const total = r.criteria_count || (sc + ic + ec);
                return `Protocol analyzed: ${sc} screening + ${ic} inclusion + ${ec} exclusion = ${total} criteria extracted`;
            }
            case 'gate.pending': {
                const role = parsed.required_role || '';
                const reason = (parsed.reasoning || '').slice(0, 150);
                return `Approval gate for ${role}: ${reason}${reason.length >= 150 ? '...' : ''}`;
            }
            case 'patients.matched': {
                const pts = r.screened_patients || r.eligibility_breakdown || [];
                const elig = pts.filter(p => (p.eligibility_status || p.status) === 'ELIGIBLE').length;
                const inelig = pts.filter(p => (p.eligibility_status || p.status) === 'INELIGIBLE').length;
                return `Patient screening complete: ${elig} eligible, ${inelig} ineligible out of ${pts.length} patients`;
            }
            case 'safety.reviewed': {
                const terms = r.medical_terms?.length || r.safety_signals?.length || 0;
                return `Safety review: ${terms} medical terms / signals flagged from AE narratives`;
            }
            case 'enrollment.initiated':
                return `Enrollment plan generated with ${r.sites?.length || 0} sites, ${r.target_enrollment || 'N/A'} target patients`;
            case 'recruitment.planned':
                return `Recruitment strategy prepared — ${r.strategies?.length || r.channels?.length || 0} approaches identified`;
            case 'dsmb.interim':
                return `DSMB interim analysis: ${r.recommendation || r.status || 'review prepared'}`;
            case 'regulatory.prepared':
                return `Regulatory submission package prepared — ${r.documents?.length || 0} documents`;
            case 'tmf.compiled':
                return `Trial Master File compiled — ${r.sections?.length || r.documents?.length || 0} sections`;
            case 'analytics.reported':
                return `Analytics report generated — ${r.metrics?.length || 0} metrics analyzed`;
            case 'sites.selected':
                return `Site selection: ${r.recommended_sites?.length || r.sites?.length || 0} sites evaluated`;
            case 'insilico.completed': {
                const chems = r.chemicals?.length || r.compounds?.length || 0;
                const dis = r.diseases?.length || 0;
                return `In-silico analysis: ${chems} compounds, ${dis} disease associations via UMLS`;
            }
            default: {
                const act = parsed.action || '';
                const reason = (parsed.reasoning || r.reasoning || r.status || '').slice(0, 150);
                if (act && reason) return `${act}: ${reason}${reason.length >= 150 ? '...' : ''}`;
                if (act) return `Action: ${act}`;
                if (reason) return reason;
                return `${agentKey.replace(/_/g, ' ')} completed processing`;
            }
        }
    } catch {
        return `${agentKey.replace(/_/g, ' ')} completed processing`;
    }
}

function ActivityEventRow({ meta, AgentIcon, evtType, summary, action, actionStyle, confidence, parsed }) {
    const [expanded, setExpanded] = useState(false);
    return (
        <Box sx={{
            p: 1.5, mb: 1, borderRadius: 1.5, cursor: 'pointer',
            borderLeft: `3px solid ${meta.color}`,
            bgcolor: expanded ? 'rgba(0,0,0,0.025)' : 'rgba(0,0,0,0.015)',
            '&:hover': { bgcolor: 'rgba(0,0,0,0.03)' },
            transition: 'background 0.15s',
        }} onClick={() => setExpanded(!expanded)}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <AgentIcon sx={{ fontSize: 16, color: meta.color }} />
                <Typography variant="caption" fontWeight={700} sx={{ color: meta.color }}>{meta.label}</Typography>
                {action && (
                    <Chip label={action.replace(/_/g, ' ')} size="small"
                        sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700,
                            bgcolor: actionStyle.bg || PALETTE.bgAlt, color: actionStyle.color || '#666' }} />
                )}
                {confidence != null && confidence > 0 && (
                    <Chip label={`${(confidence * 100).toFixed(0)}%`} size="small"
                        sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700,
                            bgcolor: confidence > 0.7 ? PALETTE.successBg : PALETTE.warningBg,
                            color: confidence > 0.7 ? PALETTE.success : PALETTE.warning }} />
                )}
                <Chip label={evtType} size="small" variant="outlined"
                    sx={{ ml: 'auto', height: 18, fontSize: '0.6rem', fontWeight: 600 }} />
                {expanded ? <ExpandLessIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                    : <ExpandMoreIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />}
            </Box>
            <Typography variant="body2" sx={{ fontSize: '0.82rem', color: 'text.primary', lineHeight: 1.5 }}>
                {summary}
            </Typography>
            <Collapse in={expanded}>
                <Box sx={{ mt: 1.5, p: 1.5, bgcolor: 'rgba(0,0,0,0.02)', borderRadius: 1, maxHeight: 300, overflow: 'auto' }}>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 1, display: 'block' }}>
                        Full Event Data
                    </Typography>
                    <pre style={{ fontSize: '0.7rem', margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#475569', fontFamily: '"Fira Code", monospace' }}>
                        {JSON.stringify(parsed, null, 2).slice(0, 3000)}
                    </pre>
                </Box>
            </Collapse>
        </Box>
    );
}

function getActionExplanation(action, confidence) {
    const pct = confidence != null ? `${(confidence * 100).toFixed(0)}%` : '?';
    const explanations = {
        auto_execute: `Confidence ${pct} >= 95% with low safety level — agent proceeded autonomously`,
        recommend: `Confidence ${pct} — requires human review before proceeding. Some event types (patient matching, enrollment, regulatory, DSMB) always require approval regardless of confidence.`,
        defer: `Confidence ${pct} < 50% — insufficient data for a decision. Agent deferred for more context.`,
        escalate: `Safety-critical event detected — escalated for immediate human review`,
    };
    return explanations[action] || `Action: ${action}`;
}

function AgentOutputCard({ agentName, output, rerunCount, feedbackForAgent }) {
    const [expanded, setExpanded] = useState(false);
    const meta = AGENT_LABELS[agentName] || { label: agentName, color: '#666', icon: SmartToyIcon };
    const IconComp = meta.icon;

    const result = output?.result || output || {};
    const action = output?.action || result?.action || 'auto_execute';
    const confidence = output?.confidence || result?.confidence;
    const reason = output?.reason || result?.reason;
    const actionStyle = ACTION_COLORS[action] || ACTION_COLORS.auto_execute;

    const summaryFields = [];
    if (result.drug_name) summaryFields.push(`Drug: ${result.drug_name}`);
    if (result.indication) summaryFields.push(`Indication: ${result.indication}`);
    if (result.study_phase) summaryFields.push(`Phase: ${result.study_phase}`);
    if (result.total_screened) summaryFields.push(`Screened: ${result.total_screened}`);
    if (result.eligible_count != null) summaryFields.push(`Eligible: ${result.eligible_count}`);
    if (result.sites_recommended) summaryFields.push(`Sites: ${result.sites_recommended}`);
    if (result.total_aes != null) summaryFields.push(`AEs: ${result.total_aes}`);
    if (result.queries_generated != null) summaryFields.push(`Queries: ${result.queries_generated}`);

    return (
        <Paper sx={{ mb: 1.5, overflow: 'hidden', border: `1px solid ${PALETTE.borderLight}` }}>
            <Box
                onClick={() => setExpanded(!expanded)}
                sx={{
                    display: 'flex', alignItems: 'center', gap: 1, p: 1.5,
                    cursor: 'pointer', '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' },
                }}
            >
                <IconComp sx={{ fontSize: 18, color: meta.color }} />
                <Typography variant="body2" fontWeight={700} sx={{ color: meta.color, flex: 1 }}>
                    {meta.label}
                </Typography>
                {rerunCount > 0 && (
                    <Tooltip title={`Re-run ${rerunCount} time(s) after inter-agent feedback`}>
                        <Chip icon={<ReplayIcon sx={{ fontSize: 10 }} />} label={`Re-run x${rerunCount}`} size="small"
                            sx={{ height: 18, fontSize: '0.55rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                    </Tooltip>
                )}
                {confidence != null && (
                    <Chip label={`${(confidence * 100).toFixed(0)}%`} size="small"
                        sx={{
                            height: 18, fontSize: '0.6rem', fontWeight: 700,
                            bgcolor: confidence > 0.7 ? PALETTE.successBg : PALETTE.warningBg,
                            color: confidence > 0.7 ? PALETTE.success : PALETTE.warning,
                        }} />
                )}
                <Tooltip title={reason || getActionExplanation(action, confidence)} arrow placement="top">
                    <Chip label={action} size="small"
                        sx={{ height: 18, fontSize: '0.6rem', fontWeight: 600, bgcolor: actionStyle.bg, color: actionStyle.color, border: `1px solid ${actionStyle.border}` }} />
                </Tooltip>
                {expanded ? <ExpandLessIcon sx={{ fontSize: 18 }} /> : <ExpandMoreIcon sx={{ fontSize: 18 }} />}
            </Box>

            {summaryFields.length > 0 && !expanded && (
                <Box sx={{ px: 1.5, pb: 1, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                    {summaryFields.map((f, i) => (
                        <Chip key={i} label={f} size="small"
                            sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'rgba(0,0,0,0.04)' }} />
                    ))}
                </Box>
            )}

            <Collapse in={expanded}>
                <Box sx={{ px: 1.5, pb: 1.5 }}>
                    {feedbackForAgent.length > 0 && (
                        <Box sx={{ mb: 1.5 }}>
                            <Typography variant="caption" fontWeight={700} color={PALETTE.agent} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                                <LoopIcon sx={{ fontSize: 12 }} /> Feedback Chain
                            </Typography>
                            {feedbackForAgent.map((fb, i) => (
                                <Box key={i} sx={{ p: 0.75, mb: 0.5, borderRadius: 1, bgcolor: PALETTE.agentBg, borderLeft: `2px solid ${PALETTE.agent}`, fontSize: '0.7rem' }}>
                                    <Typography variant="caption" fontWeight={700}>{fb.from_agent} → {fb.to_agent}</Typography>
                                    <Typography variant="caption" display="block" color="text.secondary">
                                        {fb.feedback_type}: {fb.issues?.join(', ') || fb.suggested_fix}
                                    </Typography>
                                </Box>
                            ))}
                        </Box>
                    )}
                    <Box sx={{ maxHeight: 300, overflow: 'auto' }}>
                        <Typography variant="caption" component="pre" sx={{
                            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                            fontSize: '0.7rem', color: 'text.secondary', fontFamily: 'monospace',
                            bgcolor: 'rgba(0,0,0,0.02)', p: 1, borderRadius: 1,
                        }}>
                            {JSON.stringify(result, null, 2)}
                        </Typography>
                    </Box>
                </Box>
            </Collapse>
        </Paper>
    );
}

function ConfidenceLegend() {
    const [open, setOpen] = useState(false);
    const rows = [
        { threshold: '>= 95% + low safety', action: 'auto_execute', meaning: 'Agent proceeds autonomously without human approval' },
        { threshold: '>= 75%', action: 'recommend', meaning: 'Agent recommends; waits for human review' },
        { threshold: '>= 50%', action: 'defer', meaning: 'Low confidence — deferred for more data' },
        { threshold: '< 50%', action: 'defer', meaning: 'Very low confidence — agent cannot determine action' },
        { threshold: 'Safety-critical', action: 'escalate', meaning: 'Immediate human review required' },
    ];
    return (
        <Paper sx={{ mb: 2, border: `1px solid ${PALETTE.infoBorder}` }}>
            <Box onClick={() => setOpen(!open)} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.5, cursor: 'pointer', '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' } }}>
                <InfoOutlinedIcon sx={{ fontSize: 16, color: PALETTE.info }} />
                <Typography variant="caption" fontWeight={700} color={PALETTE.info}>How Agent Decisions Work</Typography>
                <Box sx={{ flex: 1 }} />
                {open ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
            </Box>
            <Collapse in={open}>
                <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr', gap: 0.5 }}>
                        {['Confidence', 'Action', 'Meaning'].map(h => (
                            <Typography key={h} variant="caption" fontWeight={700} color="text.secondary" sx={{ pb: 0.5, borderBottom: `1px solid ${PALETTE.border}` }}>{h}</Typography>
                        ))}
                        {rows.map((r, i) => {
                            const s = ACTION_COLORS[r.action] || {};
                            return (
                                <React.Fragment key={i}>
                                    <Typography variant="caption" sx={{ py: 0.5 }}>{r.threshold}</Typography>
                                    <Chip label={r.action} size="small" sx={{ height: 18, fontSize: '0.55rem', fontWeight: 600, bgcolor: s.bg, color: s.color, border: `1px solid ${s.border}`, justifySelf: 'start' }} />
                                    <Typography variant="caption" color="text.secondary" sx={{ py: 0.5 }}>{r.meaning}</Typography>
                                </React.Fragment>
                            );
                        })}
                    </Box>
                    <Alert severity="info" sx={{ mt: 1, py: 0, '& .MuiAlert-message': { fontSize: '0.7rem' } }}>
                        Certain event types (<strong>patient matching, enrollment, regulatory, DSMB</strong>) always require human approval regardless of confidence score.
                    </Alert>
                </Box>
            </Collapse>
        </Paper>
    );
}

function InlineApprovalCard({ gate, onResolve }) {
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(false);
    const handleResolve = async (approved) => {
        setLoading(true);
        try { await onResolve({ gate_id: gate.id, approved, resolved_by: 'user', note }); } finally { setLoading(false); }
    };
    return (
        <Paper sx={{ mb: 1.5, overflow: 'hidden', border: `2px solid ${PALETTE.gateBorder}`, bgcolor: PALETTE.gateBg }}>
            <Box sx={{ px: 2, py: 1, bgcolor: PALETTE.gate, display: 'flex', alignItems: 'center', gap: 1 }}>
                <FactCheckIcon sx={{ fontSize: 16, color: '#fff' }} />
                <Typography variant="caption" fontWeight={700} color="#fff" sx={{ flex: 1 }}>Approval Required</Typography>
                <Chip label={gate.required_role?.replace(/_/g, ' ')} size="small" sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 600, fontSize: '0.6rem', height: 18 }} />
            </Box>
            <Box sx={{ p: 2 }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
                    {(gate.agent_name || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1, fontSize: '0.8rem' }}>
                    {gate.reasoning?.substring(0, 200) || 'Agent requires your review before proceeding.'}
                </Typography>
                {gate.confidence != null && (
                    <Chip label={`Confidence: ${(gate.confidence * 100).toFixed(0)}%`} size="small"
                        sx={{ mb: 1.5, bgcolor: gate.confidence >= 0.8 ? PALETTE.successBg : PALETTE.warningBg, color: gate.confidence >= 0.8 ? PALETTE.success : PALETTE.warning, fontWeight: 600, fontSize: '0.65rem', height: 20 }} />
                )}
                <TextField fullWidth size="small" multiline rows={2} placeholder="Add review note (optional)..."
                    value={note} onChange={e => setNote(e.target.value)}
                    sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { fontSize: '0.8rem' } }} />
                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Button variant="contained" size="small" startIcon={<GppGoodIcon />} onClick={() => handleResolve(true)} disabled={loading} fullWidth
                        sx={{ bgcolor: PALETTE.success, fontSize: '0.75rem', '&:hover': { bgcolor: '#047857' } }}>Approve</Button>
                    <Button variant="outlined" size="small" startIcon={<BlockIcon />} onClick={() => handleResolve(false)} disabled={loading} fullWidth
                        sx={{ borderColor: PALETTE.error, color: PALETTE.error, fontSize: '0.75rem' }}>Reject</Button>
                </Box>
            </Box>
        </Paper>
    );
}

function TabPanel({ children, value, index }) {
    return value === index ? <Box sx={{ pt: 2 }}>{children}</Box> : null;
}

const VERDICT_STYLES = {
    correct: { bg: PALETTE.successBg, color: PALETTE.success, label: 'Confirmed' },
    suspect: { bg: PALETTE.warningBg, color: PALETTE.warning, label: 'Low Confidence' },
    wrong: { bg: PALETTE.errorBg, color: PALETTE.error, label: 'Needs Review' },
    unverifiable: { bg: 'rgba(0,0,0,0.04)', color: '#666', label: 'N/A' },
};

const FIELD_LABELS_1571 = {
    drug_name: 'Drug Name', dosage_form: 'Dosage Form', route_of_administration: 'Route',
    indication: 'Indication', study_phase: 'Phase', protocol_number: 'Protocol #',
    protocol_title: 'Protocol Title', sponsor_name: 'Sponsor', sponsor_address: 'Sponsor Address',
    sponsor_city: 'City', sponsor_state: 'State', sponsor_zipcode: 'Zip',
    sponsor_country: 'Country', contact_phone: 'Phone', contact_email: 'Email',
    contact_person: 'Contact Person', monitor_name: 'Monitor', safety_officer: 'Safety Officer',
    ind_number: 'IND Number', submission_type: 'Submission Type', serial_number: 'Serial No.',
};

const FIELD_LABELS_1572 = {
    investigator_name: 'Investigator', investigator_address: 'Investigator Address',
    investigator_city: 'City', investigator_state: 'State', investigator_zip: 'Zip',
    protocol_title: 'Protocol Title', protocol_number: 'Protocol #', study_phase: 'Phase',
    irb_name: 'IRB Name', irb_address: 'IRB Address', irb_city: 'IRB City',
    research_facility: 'Research Facility', clinical_lab: 'Clinical Lab',
};

function ExtractedFieldsPanel({ fdaData, trialId, isSigned, onFieldSaved }) {
    const [expanded1571, setExpanded1571] = useState(true);
    const [expanded1572, setExpanded1572] = useState(false);
    const [editingField, setEditingField] = useState(null);
    const [editValue, setEditValue] = useState('');
    const [saving, setSaving] = useState(false);

    const selfVal = fdaData?.self_validation || {};
    const fieldScores = selfVal.field_scores || {};

    const form1571 = fdaData?.fda_1571 || {};
    const form1572 = fdaData?.fda_1572 || {};

    const hasData = Object.keys(form1571).length > 0 || Object.keys(form1572).length > 0;

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const handleSaveField = async (formType, fieldKey) => {
        setSaving(true);
        try {
            await axios.put(
                `${API_BASE_URL}${API.fdaFields(trialId)}`,
                { form_type: formType, fields: { [fieldKey]: editValue } },
                { headers }
            );
            setEditingField(null);
            if (onFieldSaved) onFieldSaved();
        } catch (err) {
            console.error('Failed to save field', err);
        }
        setSaving(false);
    };

    if (!hasData) {
        return (
            <Paper sx={{ p: 2.5, height: 'calc(100vh - 280px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Box sx={{ textAlign: 'center' }}>
                    <DescriptionIcon sx={{ fontSize: 32, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="body2" color="text.secondary">
                        Extracted field details will appear here after processing.
                    </Typography>
                </Box>
            </Paper>
        );
    }

    const renderFields = (fields, labels, formType) => {
        const entries = Object.entries(labels).map(([key, label]) => {
            const value = fields[key];
            const scoreKey = `${formType}.${key}`;
            const verdict = fieldScores[scoreKey]?.verdict || (value ? 'unverifiable' : null);
            return { key, label, value, verdict };
        });

        return entries.map(({ key, label, value, verdict }) => {
            const vs = verdict ? VERDICT_STYLES[verdict] || VERDICT_STYLES.unverifiable : null;
            const isEditing = editingField === `${formType}.${key}`;
            return (
                <Box key={key} sx={{ py: 0.5, px: 0.5, borderBottom: `1px solid rgba(0,0,0,0.04)`, '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.25 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ fontSize: '0.65rem' }}>
                            {label}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            {vs && value && (
                                <Chip label={vs.label} size="small"
                                    sx={{ height: 14, fontSize: '0.5rem', fontWeight: 700, bgcolor: vs.bg, color: vs.color }} />
                            )}
                            {isSigned ? (
                                <LockIcon sx={{ fontSize: 10, color: PALETTE.slateMuted }} />
                            ) : !isEditing && (
                                <Tooltip title="Edit field">
                                    <IconButton size="small" sx={{ p: 0 }} onClick={() => {
                                        setEditingField(`${formType}.${key}`);
                                        setEditValue(value ? (typeof value === 'string' ? value : JSON.stringify(value)) : '');
                                    }}>
                                        <EditIcon sx={{ fontSize: 10, color: PALETTE.slateMuted }} />
                                    </IconButton>
                                </Tooltip>
                            )}
                        </Box>
                    </Box>
                    {isEditing ? (
                        <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                            <TextField
                                size="small" fullWidth value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                autoFocus
                                sx={{ '& .MuiOutlinedInput-root': { fontSize: '0.7rem' }, '& .MuiOutlinedInput-input': { py: 0.5 } }}
                            />
                            <Tooltip title="Save & regenerate PDF">
                                <IconButton size="small" onClick={() => handleSaveField(formType, key)} disabled={saving} sx={{ color: PALETTE.success }}>
                                    <SaveIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                            </Tooltip>
                        </Box>
                    ) : (
                        <Typography variant="caption" sx={{
                            fontSize: '0.7rem', wordBreak: 'break-word',
                            color: value ? 'text.primary' : PALETTE.slateMuted,
                            fontStyle: value ? 'normal' : 'italic',
                        }}>
                            {value ? (typeof value === 'string' ? value.slice(0, 80) : JSON.stringify(value).slice(0, 80)) : 'Not found'}
                        </Typography>
                    )}
                </Box>
            );
        });
    };

    return (
        <Paper sx={{ p: 0, height: 'calc(100vh - 280px)', overflow: 'auto' }}>
            {isSigned && (
                <Box sx={{ px: 2, py: 0.75, bgcolor: PALETTE.successBg, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <LockIcon sx={{ fontSize: 12, color: PALETTE.success }} />
                    <Typography variant="caption" fontWeight={700} color={PALETTE.success}>
                        Fields locked — forms are electronically signed
                    </Typography>
                </Box>
            )}
            <Box onClick={() => setExpanded1571(!expanded1571)}
                sx={{ px: 2, py: 1.5, display: 'flex', alignItems: 'center', cursor: 'pointer',
                    borderBottom: `1px solid ${PALETTE.borderLight}`, '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' },
                    position: 'sticky', top: 0, bgcolor: '#fff', zIndex: 1 }}>
                <PictureAsPdfIcon sx={{ fontSize: 14, color: '#D32F2F', mr: 0.5 }} />
                <Typography variant="caption" fontWeight={700} sx={{ flex: 1 }}>1571 Fields</Typography>
                <Chip label={`${Object.values(form1571).filter(v => v).length} filled`} size="small"
                    sx={{ height: 16, fontSize: '0.55rem', fontWeight: 700, bgcolor: PALETTE.successBg, color: PALETTE.success, mr: 0.5 }} />
                {expanded1571 ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
            </Box>
            <Collapse in={expanded1571}>
                <Box sx={{ px: 1 }}>
                    {renderFields(form1571, FIELD_LABELS_1571, '1571')}
                </Box>
            </Collapse>

            <Box onClick={() => setExpanded1572(!expanded1572)}
                sx={{ px: 2, py: 1.5, display: 'flex', alignItems: 'center', cursor: 'pointer',
                    borderBottom: `1px solid ${PALETTE.borderLight}`, '&:hover': { bgcolor: 'rgba(0,0,0,0.02)' },
                    position: 'sticky', top: 0, bgcolor: '#fff', zIndex: 1 }}>
                <PictureAsPdfIcon sx={{ fontSize: 14, color: '#1565C0', mr: 0.5 }} />
                <Typography variant="caption" fontWeight={700} sx={{ flex: 1 }}>1572 Fields</Typography>
                <Chip label={`${Object.values(form1572).filter(v => v).length} filled`} size="small"
                    sx={{ height: 16, fontSize: '0.55rem', fontWeight: 700, bgcolor: PALETTE.successBg, color: PALETTE.success, mr: 0.5 }} />
                {expanded1572 ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
            </Box>
            <Collapse in={expanded1572}>
                <Box sx={{ px: 1 }}>
                    {renderFields(form1572, FIELD_LABELS_1572, '1572')}
                </Box>
            </Collapse>
        </Paper>
    );
}

export default function TrialDetailPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [trial, setTrial] = useState(null);
    const [pipelineState, setPipelineState] = useState(null);
    const [loading, setLoading] = useState(true);
    const [agentEvents, setAgentEvents] = useState([]);
    const [tab, setTab] = useState(0);
    const [gates, setGates] = useState([]);
    const [resolvedGates, setResolvedGates] = useState([]);
    const [gateSuccess, setGateSuccess] = useState('');
    const [filledForms, setFilledForms] = useState([]);
    const [selectedPdf, setSelectedPdf] = useState(null);
    const [signModalOpen, setSignModalOpen] = useState(false);
    const [signatureData, setSignatureData] = useState(null);
    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const { events } = useSSE(trialId);

    useEffect(() => { if (events.length > 0) setAgentEvents(events); }, [events]);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [trialRes, stateRes, eventsRes, gatesRes, formsRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.eventTrial(trialId)}`, { headers }).catch(() => ({ data: { events: [] } })),
                axios.get(`${API_BASE_URL}${API.gatesPending}`, { headers, params: { trial_id: trialId } }).catch(() => ({ data: { gates: [] } })),
                axios.get(`${API_BASE_URL}${API.fdaFilled}`, { headers, params: { trial_id: trialId } }).catch(() => ({ data: { forms: [] } })),
            ]);

            if (trialRes?.data) {
                setTrial(trialRes.data);
                setPipelineState(trialRes.data.pipeline_state || {});
            } else if (stateRes?.data) {
                const s = stateRes.data;
                setTrial({ trial_id: trialId, phase: s.phase, protocol_title: trialId, pipeline_state: s });
                setPipelineState(s);
            }
            if (eventsRes?.data?.events) setAgentEvents(eventsRes.data.events);
            setGates(gatesRes?.data?.gates || []);
            setFilledForms(formsRes?.data?.forms || []);

            try {
                const histRes = await axios.get(`${API_BASE_URL}${API.gatesHistory}`, { headers, params: { trial_id: trialId } });
                const allGates = histRes?.data?.gates || [];
                setResolvedGates(allGates.filter(g => g.status !== 'pending'));
            } catch { setResolvedGates([]); }

            try {
                const sigRes = await axios.get(`${API_BASE_URL}${API.fdaSignature(trialId)}`, { headers });
                if (sigRes.data?.status === 'signed') setSignatureData(sigRes.data);
                else setSignatureData(null);
            } catch { setSignatureData(null); }
        } catch (e) {
            console.error('Failed to fetch trial', e);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchData();
        const interval = setInterval(fetchData, 15000);
        return () => clearInterval(interval);
    }, [trialId]);

    const handleSignForms = async (signData) => {
        await axios.post(`${API_BASE_URL}${API.fdaSign(trialId)}`, signData, { headers });
        fetchData();
    };

    const handleGateResolve = async (data) => {
        try {
            await axios.post(`${API_BASE_URL}${API.gatesResolve}`, data, { headers });
            setGateSuccess(`Gate #${data.gate_id} ${data.approved ? 'approved' : 'rejected'}`);
            fetchData();
            setTimeout(() => setGateSuccess(''), 3000);
        } catch {}
    };

    if (loading) return <PageShell title="Trial Detail"><Box sx={{ textAlign: 'center', py: 8 }}><CircularProgress /></Box></PageShell>;
    if (!trial) return <PageShell title="Trial Detail"><Alert severity="error">Trial not found.</Alert></PageShell>;

    const completedAgents = pipelineState?.completed_agents || [];
    const runningAgents = pipelineState?.running_agents || [];
    const feedbackLog = pipelineState?.feedback_log || [];
    const rerunCounts = pipelineState?.rerun_counts || {};
    const agentOutputs = pipelineState?.agent_outputs || {};
    const deidOutput = agentOutputs?.deid_agent || {};
    const deidSummary = deidOutput?.result || deidOutput?.deid_summary || null;

    const fdaOutput = agentOutputs?.fda_extractor?.result || agentOutputs?.fda_extractor || {};
    let fdaData = fdaOutput?.result || fdaOutput || {};

    // Fallback to DB-persisted FDA data when Redis is flushed
    if ((!fdaData || Object.keys(fdaData).length === 0) && trial) {
        if (trial.fda_1571 || trial.fda_1572) {
            fdaData = {
                fda_1571: trial.fda_1571 || {},
                fda_1572: trial.fda_1572 || {},
                drug_name: trial.drug_name || trial.fda_1571?.drug_name,
                indication: trial.indication || trial.fda_1571?.indication,
                study_phase: trial.fda_1571?.study_phase,
                sponsor_name: trial.fda_1571?.sponsor_name,
                protocol_number: trial.fda_1571?.protocol_number,
            };
        }
    }

    const detectedPhase = normalizePhase(
        fdaData.study_phase || trial.phase || pipelineState?.phase
    );

    const getFeedbackForAgent = (agentName) =>
        feedbackLog.filter(fb => fb.to_agent === agentName);

    const pendingGatesForTrial = gates.filter(g => String(g.trial_id) === String(trialId) || !g.trial_id);

    const previewUrl = (filename) => `${API_BASE_URL}${API.fdaPreview(filename)}`;
    const downloadUrl = (filename) => `${API_BASE_URL}${API.fdaDownload(filename)}`;

    return (
        <PageShell
            title={trial.protocol_title || trial.trial_id}
            subtitle={`${detectedPhase.replace(/_/g, ' ')} · ${trial.drug_name || ''} · ${trial.indication || ''}`}
            actions={
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {deidSummary && (
                        <Tooltip title={`HIPAA Safe Harbor: ${deidSummary.patients_processed} patients de-identified, ${deidSummary.fields_redacted} PII fields redacted`}>
                            <Chip icon={<ShieldIcon sx={{ fontSize: 14 }} />} label="HIPAA De-ID" size="small"
                                sx={{ bgcolor: '#E8F5E9', color: '#2E7D32', fontWeight: 700, fontSize: '0.7rem' }} />
                        </Tooltip>
                    )}
                    <Tooltip title="Back to Dashboard"><IconButton onClick={() => navigate('/')} size="small"><ArrowBackIcon /></IconButton></Tooltip>
                    <Tooltip title="Refresh"><IconButton onClick={fetchData} size="small"><RefreshIcon /></IconButton></Tooltip>
                </Box>
            }
        >
            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 0 }}>
                <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto"
                    sx={{ minHeight: 40, '& .MuiTab-root': { minHeight: 40, fontSize: '0.8rem', textTransform: 'none', fontWeight: 600 } }}>
                    <Tab label="Overview" icon={<ScienceIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                    <Tab label={`Agent Outputs (${Object.keys(agentOutputs).length})`} icon={<CheckCircleIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                    <Tab label={`FDA Forms (${filledForms.length})`} icon={<PictureAsPdfIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                    <Tab label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            Approvals
                            {pendingGatesForTrial.length > 0 && (
                                <Chip label={pendingGatesForTrial.length} size="small"
                                    sx={{ height: 16, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.gate, color: '#fff', ml: 0.5 }} />
                            )}
                        </Box>
                    } icon={<FactCheckIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                    <Tab label={`Activity (${agentEvents.length})`} icon={<TimelineIcon sx={{ fontSize: 16 }} />} iconPosition="start" />
                </Tabs>
            </Box>

            {/* ── Tab 0: Overview ── */}
            <TabPanel value={tab} index={0}>
                {(fdaData.drug_name || fdaData.indication || fdaData.study_phase || fdaData.sponsor_name) && (
                    <Paper sx={{ p: 2, mb: 2 }}>
                        <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <ExplainableLabel term="FDAExtractor">Extracted Trial Data</ExplainableLabel>
                            <Chip label="Auto-extracted from PDF" size="small"
                                sx={{ ml: 1, bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontSize: '0.6rem', fontWeight: 600, height: 18 }} />
                        </Typography>
                        <Grid container spacing={2}>
                            {[
                                { label: 'Drug Name', value: fdaData.drug_name },
                                { label: 'Indication', value: fdaData.indication },
                                { label: 'Phase', value: fdaData.study_phase },
                                { label: 'Sponsor', value: fdaData.sponsor_name },
                                { label: 'Protocol #', value: fdaData.protocol_number },
                                { label: 'IND Number', value: fdaData.ind_number },
                            ].filter(f => f.value).map(field => (
                                <Grid item xs={6} sm={4} md={2} key={field.label}>
                                    <Typography variant="caption" color="text.secondary" fontWeight={600}>{field.label}</Typography>
                                    <Typography variant="body2" fontWeight={700} sx={{ fontSize: '0.85rem' }}>
                                        {typeof field.value === 'string' ? field.value.slice(0, 60) : String(field.value)}
                                    </Typography>
                                </Grid>
                            ))}
                        </Grid>

                        {/* Validation & Completeness Summary */}
                        {(fdaData.validation || fdaData.self_validation) && (
                            <Box sx={{ mt: 2 }}>
                                <Grid container spacing={2}>
                                    {[
                                        { label: 'Form 1571', data: fdaData.validation?.form_1571 },
                                        { label: 'Form 1572', data: fdaData.validation?.form_1572 },
                                    ].filter(f => f.data).map(form => (
                                        <Grid item xs={12} sm={6} key={form.label}>
                                            <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0,0,0,0.02)', border: `1px solid ${PALETTE.borderLight}` }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                                                    <Typography variant="caption" fontWeight={700}>{form.label}</Typography>
                                                    <Chip
                                                        label={`${form.data.fields_found}/${form.data.total_fields} fields`}
                                                        size="small"
                                                        sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700,
                                                            bgcolor: form.data.completeness > 0.7 ? PALETTE.successBg : form.data.completeness > 0.4 ? PALETTE.warningBg : PALETTE.errorBg,
                                                            color: form.data.completeness > 0.7 ? PALETTE.success : form.data.completeness > 0.4 ? PALETTE.warning : PALETTE.error }}
                                                    />
                                                </Box>
                                                <LinearProgress
                                                    variant="determinate"
                                                    value={Math.round((form.data.completeness || 0) * 100)}
                                                    sx={{ height: 6, borderRadius: 3, mb: 0.5,
                                                        bgcolor: 'rgba(0,0,0,0.06)',
                                                        '& .MuiLinearProgress-bar': {
                                                            bgcolor: form.data.completeness > 0.7 ? PALETTE.success : form.data.completeness > 0.4 ? PALETTE.warning : PALETTE.error,
                                                            borderRadius: 3,
                                                        },
                                                    }}
                                                />
                                                <Typography variant="caption" color="text.secondary">
                                                    {Math.round((form.data.completeness || 0) * 100)}% complete
                                                    {form.data.errors?.length > 0 && ` · ${form.data.errors.length} missing required`}
                                                </Typography>
                                            </Box>
                                        </Grid>
                                    ))}
                                </Grid>

                                {fdaData.self_validation?.overall_confidence != null && (
                                    <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                        <Tooltip title="LLM auditor verified each extracted field against source PDF text">
                                            <Chip
                                                icon={<AutoFixHighIcon sx={{ fontSize: 14 }} />}
                                                label={`AI Confidence: ${(fdaData.self_validation.overall_confidence * 100).toFixed(0)}%`}
                                                size="small"
                                                sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700,
                                                    bgcolor: fdaData.self_validation.overall_confidence > 0.8 ? PALETTE.successBg : PALETTE.warningBg,
                                                    color: fdaData.self_validation.overall_confidence > 0.8 ? PALETTE.success : PALETTE.warning }}
                                            />
                                        </Tooltip>
                                        {(fdaData.self_validation.flagged_fields?.length || 0) > 0 && (
                                            <Tooltip title={`Fields flagged: ${fdaData.self_validation.flagged_fields.join(', ')}`}>
                                                <Chip
                                                    icon={<WarningIcon sx={{ fontSize: 12 }} />}
                                                    label={`${fdaData.self_validation.flagged_fields.length} flagged`}
                                                    size="small"
                                                    sx={{ height: 22, fontSize: '0.65rem', fontWeight: 600, bgcolor: PALETTE.warningBg, color: PALETTE.warning }}
                                                />
                                            </Tooltip>
                                        )}
                                        {(fdaData.correction_log?.length || 0) > 0 && (
                                            <Tooltip title={fdaData.correction_log.map(c => `${c.field}: "${c.old_value}" -> "${c.new_value}"`).join('; ')}>
                                                <Chip
                                                    icon={<AutoFixHighIcon sx={{ fontSize: 12 }} />}
                                                    label={`${fdaData.correction_log.length} auto-corrected`}
                                                    size="small"
                                                    sx={{ height: 22, fontSize: '0.65rem', fontWeight: 600, bgcolor: PALETTE.infoBg, color: PALETTE.info }}
                                                />
                                            </Tooltip>
                                        )}
                                    </Box>
                                )}
                            </Box>
                        )}
                    </Paper>
                )}

                <Grid container spacing={3}>
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, mb: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={2}>
                                <ExplainableLabel term="TrialStateManager">Agent Pipeline</ExplainableLabel>
                            </Typography>
                            <PipelineStepper
                                agentChain={completedAgents}
                                currentAgent={runningAgents[0] || ''}
                                pendingGates={pendingGatesForTrial}
                                failedAgents={Object.keys(pipelineState?.failed_agents || {})}
                                phase={detectedPhase}
                            />
                        </Paper>
                    </Grid>

                    <Grid item xs={12} md={6}>
                        {deidSummary && (
                            <Paper sx={{ p: 2, mb: 2, border: '1px solid #C8E6C9' }}>
                                <Typography variant="subtitle2" fontWeight={700} mb={1} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <ShieldIcon sx={{ fontSize: 16, color: '#2E7D32' }} />
                                    <ExplainableLabel term="DeIDAgent">De-Identification</ExplainableLabel>
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                                    {[
                                        { label: 'Patients', value: deidSummary.patients_processed },
                                        { label: 'PII Redacted', value: deidSummary.fields_redacted },
                                        { label: 'PII Detected', value: deidSummary.pii_detected },
                                    ].map(s => (
                                        <Box key={s.label} sx={{ textAlign: 'center' }}>
                                            <Typography variant="h6" fontWeight={800} color="#2E7D32">{s.value}</Typography>
                                            <Typography variant="caption" color="text.secondary">{s.label}</Typography>
                                        </Box>
                                    ))}
                                </Box>
                                <Chip label={deidSummary.method || 'HIPAA Safe Harbor'} size="small"
                                    sx={{ mt: 1, fontSize: '0.6rem', height: 18, bgcolor: '#E8F5E9', color: '#2E7D32' }} />
                            </Paper>
                        )}

                        {/* Agentic Actions Summary */}
                        <Paper sx={{ p: 2.5, mb: 2, border: `1px solid ${PALETTE.tealBg}` }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <SmartToyIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                Agentic Actions
                            </Typography>
                            <Grid container spacing={1.5}>
                                {[
                                    { label: 'Feedback', value: feedbackLog.length, color: PALETTE.agent, icon: '↻' },
                                    { label: 'Re-runs', value: Object.values(rerunCounts).filter(c => c > 0).length, color: '#ED6C02', icon: '⟳' },
                                    { label: 'Auto-executed', value: Object.values(agentOutputs).filter(o => (o.decision?.action || o.result?.action) === 'auto_execute').length, color: PALETTE.success, icon: '✓' },
                                    { label: 'Deferred', value: Object.values(agentOutputs).filter(o => (o.decision?.action || o.result?.action) === 'defer').length, color: PALETTE.warning, icon: '⏸' },
                                ].map(s => (
                                    <Grid item xs={3} key={s.label}>
                                        <Box sx={{ textAlign: 'center', p: 1, borderRadius: 1.5, bgcolor: 'rgba(0,0,0,0.02)' }}>
                                            <Typography variant="h5" fontWeight={800} sx={{ color: s.color }}>{s.value}</Typography>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>{s.label}</Typography>
                                        </Box>
                                    </Grid>
                                ))}
                            </Grid>
                            {Object.keys(rerunCounts).length > 0 && (
                                <Box sx={{ mt: 1.5 }}>
                                    <Typography variant="caption" color="text.secondary" fontWeight={600}>Re-run Details:</Typography>
                                    {Object.entries(rerunCounts).filter(([, c]) => c > 0).map(([name, c]) => (
                                        <Chip key={name} label={`${(AGENT_LABELS[name]?.label || name)} ×${c}`} size="small"
                                            sx={{ mr: 0.5, mt: 0.5, height: 20, fontSize: '0.6rem', fontWeight: 700, bgcolor: '#FFF4E5', color: '#ED6C02' }} />
                                    ))}
                                </Box>
                            )}
                            {Object.entries(agentOutputs).filter(([, o]) => (o.decision?.action || o.result?.action) === 'defer').length > 0 && (
                                <Box sx={{ mt: 1 }}>
                                    <Typography variant="caption" color="text.secondary" fontWeight={600}>Deferred Agents:</Typography>
                                    {Object.entries(agentOutputs).filter(([, o]) => (o.decision?.action || o.result?.action) === 'defer').map(([name]) => (
                                        <Chip key={name} label={AGENT_LABELS[name]?.label || name} size="small"
                                            sx={{ mr: 0.5, mt: 0.5, height: 20, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.warningBg, color: PALETTE.warning }} />
                                    ))}
                                </Box>
                            )}
                        </Paper>

                        {feedbackLog.length > 0 && (
                            <Paper sx={{ p: 2.5 }}>
                                <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <LoopIcon sx={{ fontSize: 16, color: PALETTE.agent }} />
                                    Inter-Agent Feedback
                                    <Chip label={feedbackLog.length} size="small" sx={{ ml: 0.5, bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontSize: '0.65rem', fontWeight: 700, height: 18 }} />
                                </Typography>
                                {feedbackLog.slice(0, 10).map((fb, i) => (
                                    <Box key={i} sx={{ p: 1, mb: 0.5, borderRadius: 1, bgcolor: 'rgba(0,0,0,0.02)', borderLeft: `2px solid ${PALETTE.agent}` }}>
                                        <Typography variant="caption" fontWeight={700}>{fb.from_agent} → {fb.to_agent}</Typography>
                                        <Typography variant="caption" display="block" color="text.secondary">
                                            {fb.feedback_type}: {fb.issues?.join(', ')}
                                            {fb.severity && <Chip label={fb.severity} size="small" sx={{ ml: 0.5, height: 14, fontSize: '0.5rem' }} />}
                                        </Typography>
                                    </Box>
                                ))}
                            </Paper>
                        )}
                    </Grid>
                </Grid>
            </TabPanel>

            {/* ── Tab 1: Agent Outputs ── */}
            <TabPanel value={tab} index={1}>
                <ConfidenceLegend />

                {Object.keys(rerunCounts).length > 0 && (
                    <Alert severity="info" sx={{ mb: 2, py: 0.5, '& .MuiAlert-message': { fontSize: '0.75rem' } }}>
                        <strong>Re-runs detected:</strong>{' '}
                        {Object.entries(rerunCounts).filter(([, c]) => c > 0).map(([name, c]) => `${(AGENT_LABELS[name]?.label || name)} (x${c})`).join(', ')}
                        {' — '}these agents were re-run after receiving inter-agent feedback.
                    </Alert>
                )}

                {Object.keys(agentOutputs).length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 6 }}>
                        <SmartToyIcon sx={{ fontSize: 40, color: PALETTE.slateMuted, mb: 1 }} />
                        <Typography variant="body2" color="text.secondary">No agent outputs yet. Pipeline may still be running.</Typography>
                    </Box>
                ) : (
                    Object.entries(agentOutputs).map(([agentName, output]) => (
                        <AgentOutputCard
                            key={agentName}
                            agentName={agentName}
                            output={output}
                            rerunCount={rerunCounts[agentName] || 0}
                            feedbackForAgent={getFeedbackForAgent(agentName)}
                        />
                    ))
                )}
            </TabPanel>

            {/* ── Tab 2: FDA Forms ── */}
            <TabPanel value={tab} index={2}>
                {signatureData && (
                    <Alert
                        severity="success"
                        icon={<DrawIcon sx={{ fontSize: 20 }} />}
                        sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.85rem' } }}
                    >
                        <strong>Signed</strong> by {signatureData.signer_name} ({signatureData.signer_role})
                        on {new Date(signatureData.timestamp).toLocaleString()}
                    </Alert>
                )}
                <Grid container spacing={2}>
                    <Grid item xs={12} md={3}>
                        {filledForms.length === 0 ? (
                            <Paper sx={{ p: 3, textAlign: 'center' }}>
                                <DescriptionIcon sx={{ fontSize: 40, color: PALETTE.slateMuted, mb: 1 }} />
                                <Typography variant="body2" color="text.secondary">
                                    No agent-filled forms yet. Forms appear after the FDAExtractorAgent processes the protocol PDF.
                                </Typography>
                            </Paper>
                        ) : (
                            <>
                                {filledForms.map(form => (
                                    <Box key={form.filename} sx={{
                                        p: 1.5, mb: 1, borderRadius: 1.5, cursor: 'pointer', transition: 'all 0.15s',
                                        border: `1px solid ${selectedPdf === form.filename ? PALETTE.teal : PALETTE.borderLight}`,
                                        bgcolor: selectedPdf === form.filename ? 'rgba(13,148,136,0.05)' : 'transparent',
                                        '&:hover': { borderColor: PALETTE.teal },
                                    }} onClick={() => setSelectedPdf(form.filename)}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                            <PictureAsPdfIcon sx={{ color: form.form_type === '1571' ? '#D32F2F' : '#1565C0', fontSize: 20 }} />
                                            <Box sx={{ flex: 1 }}>
                                                <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8125rem' }}>FDA {form.form_type}</Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    {form.created_at ? new Date(form.created_at).toLocaleDateString() : ''} · {form.size ? `${(form.size / 1024).toFixed(0)} KB` : ''}
                                                </Typography>
                                            </Box>
                                            <Tooltip title="Download">
                                                <IconButton size="small" onClick={e => { e.stopPropagation(); window.open(downloadUrl(form.filename), '_blank'); }}>
                                                    <DownloadIcon sx={{ fontSize: 16 }} />
                                                </IconButton>
                                            </Tooltip>
                                        </Box>
                                    </Box>
                                ))}
                                {!signatureData && (
                                    <Button
                                        variant="contained"
                                        startIcon={<DrawIcon />}
                                        fullWidth
                                        onClick={() => setSignModalOpen(true)}
                                        sx={{
                                            mt: 1.5, bgcolor: PALETTE.teal, fontWeight: 700,
                                            '&:hover': { bgcolor: '#0f766e' },
                                        }}
                                    >
                                        E-Sign Forms
                                    </Button>
                                )}
                            </>
                        )}
                    </Grid>
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 0, height: 'calc(100vh - 280px)', display: 'flex', flexDirection: 'column' }}>
                            {selectedPdf ? (
                                <>
                                    <Box sx={{ px: 2.5, py: 1.5, display: 'flex', alignItems: 'center', gap: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                        <VisibilityIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                        <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1, fontSize: '0.8rem' }}>{selectedPdf}</Typography>
                                        <Chip label="Read-only" size="small" sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontSize: '0.6rem', fontWeight: 700, height: 18 }} />
                                    </Box>
                                    <Box sx={{ flex: 1 }}>
                                        <iframe src={`${previewUrl(selectedPdf)}#toolbar=1&navpanes=0`} width="100%" height="100%" style={{ border: 'none' }} title="FDA Form Preview" />
                                    </Box>
                                </>
                            ) : (
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', flexDirection: 'column' }}>
                                    <PictureAsPdfIcon sx={{ fontSize: 64, color: PALETTE.borderLight, mb: 2 }} />
                                    <Typography variant="h6" color="text.secondary" fontWeight={600}>Select a Form to Preview</Typography>
                                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: 380, textAlign: 'center' }}>
                                        Agent-filled FDA forms appear on the left. Click one to preview.
                                    </Typography>
                                </Box>
                            )}
                        </Paper>
                    </Grid>

                    {/* Extracted Fields Detail Panel */}
                    <Grid item xs={12} md={3}>
                        <ExtractedFieldsPanel
                            fdaData={fdaData}
                            trialId={trialId}
                            isSigned={!!signatureData}
                            onFieldSaved={fetchData}
                        />
                    </Grid>
                </Grid>
            </TabPanel>

            {/* ── Tab 3: Approvals ── */}
            <TabPanel value={tab} index={3}>
                {gateSuccess && <Alert severity="success" sx={{ mb: 2 }}>{gateSuccess}</Alert>}
                {pendingGatesForTrial.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                        <FactCheckIcon sx={{ fontSize: 40, color: PALETTE.slateMuted, mb: 1 }} />
                        <Typography variant="h6" color="text.secondary">No pending approvals for this trial</Typography>
                        <Typography variant="body2" color="text.secondary" mt={1}>
                            Agent decisions are either auto-executed or already reviewed.
                        </Typography>
                    </Box>
                ) : (
                    <Grid container spacing={2}>
                        {pendingGatesForTrial.map(gate => (
                            <Grid item xs={12} md={6} key={gate.id}>
                                <InlineApprovalCard gate={gate} onResolve={handleGateResolve} />
                            </Grid>
                        ))}
                    </Grid>
                )}
                {resolvedGates.length > 0 && (
                    <Box sx={{ mt: 3 }}>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1, color: PALETTE.navy }}>
                            Resolution History ({resolvedGates.length})
                        </Typography>
                        <TableContainer component={Paper} variant="outlined">
                            <Table size="small">
                                <TableHead>
                                    <TableRow sx={{ bgcolor: PALETTE.bgAlt }}>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Gate</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Agent</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Status</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Resolved By</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Note</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Time</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {resolvedGates.map(g => (
                                        <TableRow key={g.id} hover>
                                            <TableCell>#{g.id}</TableCell>
                                            <TableCell>{g.agent_name}</TableCell>
                                            <TableCell>
                                                <Chip label={g.status} size="small"
                                                    color={g.status === 'approved' ? 'success' : 'error'}
                                                    variant="outlined"
                                                    sx={{ fontWeight: 600, fontSize: '0.65rem', height: 18 }} />
                                            </TableCell>
                                            <TableCell>{g.resolved_by || '—'}</TableCell>
                                            <TableCell sx={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>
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
                    </Box>
                )}
            </TabPanel>

            {/* ── Tab 4: Activity Log ── */}
            <TabPanel value={tab} index={4}>
                {agentEvents.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 6 }}>
                        <SmartToyIcon sx={{ fontSize: 40, color: PALETTE.slateMuted, mb: 1 }} />
                        <Typography variant="body2" color="text.secondary">No agent events recorded yet for this trial.</Typography>
                    </Box>
                ) : (
                    <Box sx={{ maxHeight: 600, overflow: 'auto' }}>
                        {agentEvents.slice(0, 50).map((evt, i) => {
                            const agentKey = evt.agent || evt.source_agent || '';
                            const meta = AGENT_LABELS[agentKey] || { label: agentKey || 'System', color: '#666' };
                            const AgentIcon = meta.icon || SmartToyIcon;

                            let parsed = evt.payload || evt.data || {};
                            if (typeof parsed === 'string') {
                                try { parsed = JSON.parse(parsed); } catch { parsed = {}; }
                            }
                            const action = parsed.action || parsed.result?.action || '';
                            const confidence = parsed.confidence || evt.data?.confidence;
                            const evtType = evt.event_type || evt.type || '';

                            const summary = summarizeActivityEvent(evtType, parsed, agentKey);
                            const actionStyle = ACTION_COLORS[action] || {};

                            return (
                                <ActivityEventRow key={i} meta={meta} AgentIcon={AgentIcon}
                                    evtType={evtType} summary={summary} action={action}
                                    actionStyle={actionStyle} confidence={confidence} parsed={parsed} />
                            );
                        })}
                    </Box>
                )}
            </TabPanel>

            <SignatureModal
                open={signModalOpen}
                onClose={() => setSignModalOpen(false)}
                onSubmit={handleSignForms}
                trialId={trialId}
                hasPendingGates={pendingGatesForTrial.length > 0}
                pendingGateAgents={pendingGatesForTrial.map(g => g.agent_name).filter(Boolean)}
            />
        </PageShell>
    );
}
