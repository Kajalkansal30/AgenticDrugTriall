import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Accordion, AccordionSummary, AccordionDetails,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    TextField, InputAdornment, LinearProgress, Alert, Tooltip, CircularProgress,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import BlockIcon from '@mui/icons-material/Block';
import FilterListIcon from '@mui/icons-material/FilterList';
import SearchIcon from '@mui/icons-material/Search';
import BiotechIcon from '@mui/icons-material/Biotech';
import VerifiedIcon from '@mui/icons-material/Verified';
import ShieldIcon from '@mui/icons-material/Shield';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';

const LAB_KEYWORDS = [
    'wbc', 'platelets', 'bilirubin', 'transaminases', 'alt', 'ast', 'creatinine',
    'phosphatase', 'ggt', 'glucose', 'electrolytes', 'hemoglobin', 'hematocrit',
    'neutrophil', 'lymphocyte', 'uln', 'mm3', 'mg/dl', 'g/dl', 'iu/l', 'ctcae',
    'ekg', 'ecg', 'qtc', 'qrs', 'pr interval',
];

function isLabCriterion(text) {
    const lower = (text || '').toLowerCase();
    return LAB_KEYWORDS.some(kw => lower.includes(kw));
}

function extractLabInfo(text) {
    const lower = text.toLowerCase();
    const patterns = [
        { key: 'WBC', pattern: /wbc|white blood cell/i },
        { key: 'Platelets', pattern: /platelet/i },
        { key: 'Total Bilirubin', pattern: /bilirubin/i },
        { key: 'ALT/AST', pattern: /transaminase|alt|ast/i },
        { key: 'Creatinine', pattern: /creatinine/i },
        { key: 'Alkaline Phosphatase', pattern: /alkaline phosphatase/i },
        { key: 'GGT', pattern: /ggt|gamma.?glutamyl/i },
        { key: 'Fasting Glucose', pattern: /fasting glucose|glucose/i },
        { key: 'Electrolytes', pattern: /electrolyte/i },
        { key: 'EKG/QTc', pattern: /ekg|ecg|qtc|qrs/i },
    ];
    for (const { key, pattern } of patterns) {
        if (pattern.test(lower)) return key;
    }
    return 'Lab Parameter';
}

function extractRange(text) {
    const patterns = [
        /(\d[\d,.]+\s*[-–]\s*\d[\d,.]+\s*\/?\w*)/,
        /(<\s*\d[\d,.]*\s*x?\s*ULN)/i,
        /(up to\s*\d[\d,.]*\s*\/?\w*)/i,
        /(\d[\d,.]*\s*\/?\w{2,})/,
    ];
    for (const p of patterns) {
        const m = text.match(p);
        if (m) return m[1].trim();
    }
    return 'Within normal range';
}

export default function UserCriteriaPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [searchText, setSearchText] = useState('');
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { pipelineState, completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'protocol_designer', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('protocol_designer');
    const isRunning = runningAgents.includes('protocol_designer');
    const result = getAgentOutput('protocol_designer');
    const pd = result.protocol_data || result;
    const screening = pd.screening_criteria || [];
    const inclusion = pd.inclusion_criteria || [];
    const exclusion = pd.exclusion_criteria || [];

    const filteredCriteria = useMemo(() => {
        const q = searchText.toLowerCase();
        const filter = (arr) => q ? arr.filter(c => c.toLowerCase().includes(q)) : arr;
        return { screening: filter(screening), inclusion: filter(inclusion), exclusion: filter(exclusion) };
    }, [screening, inclusion, exclusion, searchText]);

    const labValues = useMemo(() => {
        const labs = [];
        const addLabs = (arr, source) => {
            arr.forEach(c => {
                if (isLabCriterion(c)) labs.push({ parameter: extractLabInfo(c), range: extractRange(c), source, text: c });
            });
        };
        addLabs(screening, 'Screening');
        addLabs(exclusion, 'Exclusion');
        addLabs(inclusion, 'Inclusion');
        return labs;
    }, [screening, inclusion, exclusion]);

    const totalCount = screening.length + inclusion.length + exclusion.length;

    if (!isComplete) {
        if (!isRunning) {
            return (
                <Box sx={{ textAlign: 'center', py: 8 }}>
                    <HourglassEmptyIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 2 }} />
                    <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy }}>
                        Waiting to Start
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate, maxWidth: 400, mx: 'auto' }}>
                        This step will run after earlier agents complete.
                    </Typography>
                </Box>
            );
        }
        return (
            <Box sx={{ textAlign: 'center', py: 8 }}>
                <CircularProgress sx={{ color: PALETTE.teal }} />
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>
                    Extracting Eligibility Criteria
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    The AI agent is analyzing the protocol for screening, inclusion, and exclusion criteria...
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>Eligibility Criteria — Approved</strong> ({totalCount} criteria extracted). Advancing to next step...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="protocol_designer"
                agentOutput={result}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.protocol_designer}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.protocol_designer}
            />
            <AgentReviewBar
                agentName="protocol_designer"
                isComplete={isComplete}
                feedbackSent={feedbackSent.protocol_designer}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.protocol_designer}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.protocol_designer}
                rerunCount={pipelineState?.rerun_counts?.protocol_designer || 0}
            />
            <AgentAuditBanner
                agentName="protocol_designer"
                rerunCount={pipelineState?.rerun_counts?.protocol_designer || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>
                Eligibility Criteria
            </Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                AI-extracted screening, inclusion, and exclusion criteria
            </Typography>

            {/* Summary Header */}
            <Paper sx={{ p: 2.5, mb: 2.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
                    <Typography variant="subtitle1" fontWeight={700}>{totalCount} Total Criteria</Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Chip icon={<FilterListIcon sx={{ fontSize: 14 }} />} label={`${screening.length} Screening`}
                            sx={{ bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 700 }} />
                        <Chip icon={<CheckCircleIcon sx={{ fontSize: 14 }} />} label={`${inclusion.length} Inclusion`}
                            sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700 }} />
                        <Chip icon={<BlockIcon sx={{ fontSize: 14 }} />} label={`${exclusion.length} Exclusion`}
                            sx={{ bgcolor: PALETTE.errorBg, color: PALETTE.error, fontWeight: 700 }} />
                        {labValues.length > 0 && (
                            <Chip icon={<BiotechIcon sx={{ fontSize: 14 }} />} label={`${labValues.length} Lab Values`}
                                sx={{ bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />
                        )}
                    </Box>
                </Box>
                {pd.feasibility_score != null && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2 }}>
                        <Typography variant="caption" fontWeight={600} color="text.secondary">Feasibility</Typography>
                        <LinearProgress variant="determinate" value={pd.feasibility_score * 100}
                            sx={{ width: 80, height: 6, borderRadius: 3, bgcolor: 'rgba(0,0,0,0.06)',
                                '& .MuiLinearProgress-bar': { bgcolor: pd.feasibility_score > 0.7 ? PALETTE.success : PALETTE.warning, borderRadius: 3 } }} />
                        <Chip label={`${(pd.feasibility_score * 100).toFixed(0)}%`} size="small"
                            sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: pd.feasibility_score > 0.7 ? PALETTE.successBg : PALETTE.warningBg, color: pd.feasibility_score > 0.7 ? PALETTE.success : PALETTE.warning }} />
                    </Box>
                )}
            </Paper>

            <TextField size="small" fullWidth placeholder="Search criteria..." value={searchText} onChange={(e) => setSearchText(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: PALETTE.slateMuted }} /></InputAdornment> }}
                sx={{ mb: 2.5 }} />

            <Grid container spacing={2.5}>
                <Grid item xs={12} md={8}>
                    {[
                        { title: 'Screening Criteria', items: filteredCriteria.screening, color: PALETTE.info, border: PALETTE.infoBorder, bg: PALETTE.infoBg, icon: <FilterListIcon /> },
                        { title: 'Inclusion Criteria', items: filteredCriteria.inclusion, color: PALETTE.success, border: PALETTE.successBorder, bg: PALETTE.successBg, icon: <CheckCircleIcon /> },
                        { title: 'Exclusion Criteria', items: filteredCriteria.exclusion, color: PALETTE.error, border: PALETTE.errorBorder, bg: PALETTE.errorBg, icon: <BlockIcon /> },
                    ].map((section) => (
                        <Accordion key={section.title} defaultExpanded sx={{ mb: 1.5, '&:before': { display: 'none' }, borderRadius: '8px !important', overflow: 'hidden', border: `1px solid ${section.border}` }}>
                            <AccordionSummary expandIcon={<ExpandMoreIcon />}
                                sx={{ bgcolor: section.bg, '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1 } }}>
                                {React.cloneElement(section.icon, { sx: { color: section.color, fontSize: 20 } })}
                                <Typography fontWeight={700} sx={{ color: section.color }}>{section.title}</Typography>
                                <Chip label={section.items.length} size="small"
                                    sx={{ ml: 'auto', mr: 1, height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: `${section.color}15`, color: section.color }} />
                            </AccordionSummary>
                            <AccordionDetails sx={{ p: 0 }}>
                                {section.items.map((c, i) => (
                                    <Box key={i} sx={{ display: 'flex', gap: 1.5, p: 1.5, alignItems: 'flex-start', borderBottom: `1px solid ${PALETTE.borderLight}`, '&:hover': { bgcolor: 'rgba(0,0,0,0.015)' } }}>
                                        <Chip label={i + 1} size="small" sx={{ minWidth: 28, height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: section.bg, color: section.color }} />
                                        <Box sx={{ flex: 1 }}>
                                            <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{c}</Typography>
                                            {isLabCriterion(c) && (
                                                <Chip icon={<BiotechIcon sx={{ fontSize: 12 }} />} label="Lab Value" size="small"
                                                    sx={{ mt: 0.5, height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                            )}
                                        </Box>
                                    </Box>
                                ))}
                                {section.items.length === 0 && (
                                    <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                                        {searchText ? 'No matches' : 'None extracted'}
                                    </Typography>
                                )}
                            </AccordionDetails>
                        </Accordion>
                    ))}
                </Grid>

                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 2, position: 'sticky', top: 16, border: `1px solid ${PALETTE.agentBorder}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <BiotechIcon sx={{ color: PALETTE.agent, fontSize: 20 }} />
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.agent }}>Lab Values Summary</Typography>
                        </Box>
                        {labValues.length === 0 ? (
                            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>No lab value criteria detected</Typography>
                        ) : (
                            <TableContainer sx={{ maxHeight: 500 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Parameter</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Range</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Source</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {labValues.map((lv, i) => (
                                            <Tooltip key={i} title={lv.text} placement="left" arrow>
                                                <TableRow hover sx={{ cursor: 'help' }}>
                                                    <TableCell sx={{ fontSize: '0.75rem', fontWeight: 600 }}>{lv.parameter}</TableCell>
                                                    <TableCell>
                                                        <Chip label={lv.range} size="small" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                                    </TableCell>
                                                    <TableCell>
                                                        <Chip label={lv.source} size="small" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 600,
                                                            bgcolor: lv.source === 'Exclusion' ? PALETTE.errorBg : PALETTE.infoBg,
                                                            color: lv.source === 'Exclusion' ? PALETTE.error : PALETTE.info }} />
                                                    </TableCell>
                                                </TableRow>
                                            </Tooltip>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        )}
                    </Paper>

                    {(pd.feasibility_concerns || []).length > 0 && (
                        <Paper sx={{ p: 2, mt: 2, border: `1px solid ${PALETTE.warningBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                <ShieldIcon sx={{ color: PALETTE.warning, fontSize: 18 }} />
                                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.warning }}>Feasibility Concerns</Typography>
                            </Box>
                            {pd.feasibility_concerns.map((c, i) => (
                                <Alert key={i} severity="warning" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>{c}</Alert>
                            ))}
                        </Paper>
                    )}
                </Grid>
            </Grid>

        </Box>
    );
}
