import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, IconButton, LinearProgress, Alert, Collapse, CircularProgress,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import HelpIcon from '@mui/icons-material/Help';
import ShieldIcon from '@mui/icons-material/Shield';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import BlockIcon from '@mui/icons-material/Block';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import PersonIcon from '@mui/icons-material/Person';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';
import AgentExplainer from '../../components/AgentExplainer';
import AgentReasoningCard from '../../components/AgentReasoningCard';
import ExplainableLabel from '../../components/ExplainableLabel';


const STATUS_CONFIG = {
    ELIGIBLE: { color: PALETTE.success, bgcolor: PALETTE.successBg, icon: <CheckCircleIcon sx={{ fontSize: 14 }} />, label: 'Eligible' },
    POTENTIALLY_ELIGIBLE: { color: PALETTE.warning, bgcolor: PALETTE.warningBg, icon: <HelpIcon sx={{ fontSize: 14 }} />, label: 'Potentially Eligible' },
    INELIGIBLE: { color: PALETTE.error, bgcolor: PALETTE.errorBg, icon: <CancelIcon sx={{ fontSize: 14 }} />, label: 'Ineligible' },
    UNKNOWN: { color: PALETTE.slate, bgcolor: PALETTE.bgAlt, icon: <HelpIcon sx={{ fontSize: 14 }} />, label: 'Unknown' },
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
                            <Typography variant="caption" fontWeight={700} color={PALETTE.info} sx={{ mb: 0.5, display: 'block' }}>Reasoning</Typography>
                            <Typography variant="body2" sx={{ fontSize: '0.82rem', lineHeight: 1.5 }}>{reasoning}</Typography>
                        </Box>
                    </Grid>
                )}
                {inclDetails.length > 0 && (
                    <Grid item xs={12} md={6}>
                        <Paper variant="outlined" sx={{ p: 1.5, border: `1px solid ${PALETTE.successBorder}` }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.success, mb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <CheckCircleIcon sx={{ fontSize: 14 }} />
                                <ExplainableLabel term="PatientMatcher" variant="caption" sx={{ color: PALETTE.success, fontWeight: 700 }}>
                                    Inclusion
                                </ExplainableLabel>
                                {' '}({inclDetails.length})
                            </Typography>
                            {inclDetails.map((d, i) => (
                                <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.5, alignItems: 'flex-start' }}>
                                    {d.met ? <CheckCircleIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} /> : <CancelIcon sx={{ fontSize: 14, color: PALETTE.error, mt: 0.3 }} />}
                                    <Typography variant="body2" sx={{ fontSize: '0.78rem' }}>{d.text || d.criterion || `Criterion ${i + 1}`}</Typography>
                                </Box>
                            ))}
                        </Paper>
                    </Grid>
                )}
                {exclDetails.length > 0 && (
                    <Grid item xs={12} md={6}>
                        <Paper variant="outlined" sx={{ p: 1.5, border: `1px solid ${PALETTE.errorBorder}` }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.error, mb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <BlockIcon sx={{ fontSize: 14 }} />
                                <ExplainableLabel term="PatientMatcher" variant="caption" sx={{ color: PALETTE.error, fontWeight: 700 }}>
                                    Exclusion
                                </ExplainableLabel>
                                {' '}({exclDetails.length})
                            </Typography>
                            {exclDetails.map((d, i) => {
                                const triggered = d.met || d.triggered;
                                return (
                                    <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.5, alignItems: 'flex-start' }}>
                                        {triggered ? <CancelIcon sx={{ fontSize: 14, color: PALETTE.error, mt: 0.3 }} /> : <CheckCircleIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} />}
                                        <Typography variant="body2" sx={{ fontSize: '0.78rem', color: triggered ? PALETTE.error : 'text.primary' }}>
                                            {d.text || d.criterion || `Exclusion ${i + 1}`}
                                        </Typography>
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
            </Grid>
        </Box>
    );
}

function PatientRow({ patient, index }) {
    const [expanded, setExpanded] = useState(false);
    const status = patient.eligibility_status || patient.status || 'UNKNOWN';
    const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.UNKNOWN;
    const hasDetails = (patient.inclusion_details?.length || 0) > 0 || (patient.exclusion_details?.length || 0) > 0
        || patient.reasoning_summary || patient.reasoning || (patient.concerns?.length || 0) > 0;

    return (
        <>
            <TableRow hover sx={{ cursor: hasDetails ? 'pointer' : 'default' }} onClick={() => hasDetails && setExpanded(!expanded)}>
                <TableCell sx={{ fontSize: '0.75rem', fontWeight: 600, fontFamily: 'monospace' }}>
                    {patient.patient_id}
                    {patient.is_deidentified && <ShieldIcon sx={{ fontSize: 10, color: PALETTE.success, ml: 0.5, verticalAlign: 'text-top' }} />}
                </TableCell>
                <TableCell>
                    <Chip label={cfg.label} size="small" icon={cfg.icon}
                        sx={{ bgcolor: cfg.bgcolor, color: cfg.color, fontSize: '0.65rem', fontWeight: 700, height: 22 }} />
                </TableCell>
                <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <LinearProgress variant="determinate" value={(patient.score || 0) * 100}
                            sx={{ flex: 1, height: 4, borderRadius: 2, bgcolor: 'rgba(0,0,0,0.05)',
                                '& .MuiLinearProgress-bar': { bgcolor: (patient.score || 0) > 0.7 ? PALETTE.success : (patient.score || 0) > 0.4 ? PALETTE.warning : PALETTE.error } }} />
                        <Typography variant="caption" fontWeight={700} sx={{ minWidth: 30 }}>{((patient.score || 0) * 100).toFixed(0)}%</Typography>
                    </Box>
                </TableCell>
                <TableCell sx={{ fontSize: '0.8rem' }}>{patient.age_group || (patient.age ? `${Math.floor(patient.age / 10) * 10}-${Math.floor(patient.age / 10) * 10 + 9}` : '—')}</TableCell>
                <TableCell sx={{ fontSize: '0.8rem' }}>{patient.criteria_met || 0}/{patient.criteria_total || 0}</TableCell>
                <TableCell sx={{ width: 32 }}>
                    {hasDetails && (
                        <IconButton size="small" onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}>
                            {expanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                        </IconButton>
                    )}
                </TableCell>
            </TableRow>
            {expanded && (
                <TableRow><TableCell colSpan={6} sx={{ p: 0 }}>
                    <Collapse in={expanded} timeout="auto" unmountOnExit><PatientDetailPanel patient={patient} /></Collapse>
                </TableCell></TableRow>
            )}
        </>
    );
}

export default function UserScreeningPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);
    const [filterStatus, setFilterStatus] = useState('ALL');

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'patient_matcher', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('patient_matcher');
    const isRunning = runningAgents.includes('patient_matcher');
    const isFlaggedReanalyzing = feedbackSent.patient_matcher === 'flagged' && !isComplete;
    const result = getAgentOutput('patient_matcher');
    const allPatients = result?.screened_patients || result?.eligibility_breakdown || [];
    const summary = result?.summary || {};
    const isDeidentified = allPatients.some(p => p.is_deidentified);

    const statusCounts = {
        ELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'ELIGIBLE').length,
        POTENTIALLY_ELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'POTENTIALLY_ELIGIBLE').length,
        INELIGIBLE: allPatients.filter(p => (p.eligibility_status || p.status) === 'INELIGIBLE').length,
    };

    const patients = filterStatus === 'ALL' ? allPatients : allPatients.filter(p => (p.eligibility_status || p.status) === filterStatus);

    if (!isComplete) {
        if (isFlaggedReanalyzing) {
            return (
                <Box sx={{ textAlign: 'center', py: 8 }}>
                    <CircularProgress sx={{ color: PALETTE.warning }} />
                    <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>
                        Re-analyzing with Your Feedback...
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate, maxWidth: 400, mx: 'auto' }}>
                        The agent is running again using your corrections. Updated results will appear shortly.
                    </Typography>
                </Box>
            );
        }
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
                    <ExplainableLabel term="Screening" variant="h6" sx={{ color: PALETTE.navy, fontWeight: 600 }}>Screening</ExplainableLabel>
                    {' '}Patients
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    Matching patients against{' '}
                    <ExplainableLabel term="Screening" variant="body2" sx={{ color: PALETTE.slate }}>eligibility criteria</ExplainableLabel>
                    ...
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}><strong>Patient Screening — Approved</strong>. Advancing...</Alert>
            )}
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="patient_matcher" agentOutput={result}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.patient_matcher}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.patient_matcher} />
            <AgentReviewBar
                agentName="patient_matcher"
                isComplete={isComplete}
                feedbackSent={feedbackSent.patient_matcher}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.patient_matcher}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.patient_matcher}
                rerunCount={pipelineState?.rerun_counts?.patient_matcher || 0}
            />
            <AgentAuditBanner
                agentName="patient_matcher"
                rerunCount={pipelineState?.rerun_counts?.patient_matcher || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />
            <AgentExplainer>
                Patient screening evaluates each candidate against the study's inclusion and exclusion criteria. The eligibility score indicates how well a patient matches — higher scores mean more criteria are met.
            </AgentExplainer>
            <AgentReasoningCard
                agentName="patient_matcher"
                reasoning={result?.reasoning || result?.result?.reasoning}
                action={autoAdvance.action}
                duration={result?.duration_ms}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>
                <ExplainableLabel term="Screening" variant="h5" sx={{ color: PALETTE.navy, fontWeight: 700 }}>Patient Screening</ExplainableLabel>
            </Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                <ExplainableLabel term="PatientMatcher" variant="body2" sx={{ color: PALETTE.slate }}>Eligibility</ExplainableLabel>
                {' '}results with detailed reasoning
                {isDeidentified && <Chip icon={<ShieldIcon sx={{ fontSize: 12 }} />} label="De-Identified" size="small" sx={{ ml: 1, bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700, fontSize: '0.65rem', height: 20 }} />}
            </Typography>

            <Paper elevation={0} sx={{ p: 1.5, mb: 2.5, bgcolor: PALETTE.bgAlt, border: `1px solid ${PALETTE.border}`, borderRadius: 2 }}>
                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navy, display: 'block', mb: 0.5 }}>
                    Eligibility Score Guide
                </Typography>
                <Typography variant="caption" sx={{ color: PALETTE.slate, display: 'block' }}>
                    0% = meets no criteria, 100% = meets all criteria. Patients above 70% are typically eligible; 40-70% may need further review; below 40% are likely ineligible.
                </Typography>
                <Typography variant="caption" sx={{ color: PALETTE.slate, display: 'block', mt: 0.75 }}>
                    Operational teams also track the{' '}
                    <ExplainableLabel term="Screen Failure Rate" variant="caption" sx={{ color: PALETTE.slate }}>Screen Failure Rate</ExplainableLabel>
                    {' '}(share of screened participants who do not proceed to enrollment).
                </Typography>
            </Paper>

            <Grid container spacing={2} sx={{ mb: 2 }}>
                {[
                    { label: 'Total Screened', value: summary.total_screened || allPatients.length, color: PALETTE.info, filter: 'ALL' },
                    { label: 'Eligible', value: summary.eligible || statusCounts.ELIGIBLE, color: PALETTE.success, filter: 'ELIGIBLE' },
                    { label: 'Potentially Eligible', value: summary.potentially_eligible || statusCounts.POTENTIALLY_ELIGIBLE, color: PALETTE.warning, filter: 'POTENTIALLY_ELIGIBLE' },
                    { label: 'Ineligible', value: summary.ineligible || statusCounts.INELIGIBLE, color: PALETTE.error, filter: 'INELIGIBLE' },
                ].map((card) => (
                    <Grid item xs={3} key={card.label}>
                        <Paper sx={{ p: 2, textAlign: 'center', cursor: 'pointer',
                            border: filterStatus === card.filter ? `2px solid ${card.color}` : '2px solid transparent',
                            '&:hover': { border: `2px solid ${card.color}40` } }}
                            onClick={() => setFilterStatus(filterStatus === card.filter ? 'ALL' : card.filter)}>
                            <Typography variant="h4" fontWeight={800} sx={{ color: card.color }}>{card.value}</Typography>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                {card.label === 'Total Screened' ? (
                                    <ExplainableLabel term="Screening" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>Total Screened</ExplainableLabel>
                                ) : (
                                    card.label
                                )}
                            </Typography>
                        </Paper>
                    </Grid>
                ))}
            </Grid>

            {filterStatus !== 'ALL' && (
                <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" color="text.secondary">Showing {patients.length} {filterStatus.replace(/_/g, ' ').toLowerCase()}</Typography>
                    <Chip label="Clear" size="small" onClick={() => setFilterStatus('ALL')} sx={{ cursor: 'pointer', fontSize: '0.7rem', height: 22 }} />
                </Box>
            )}

            {patients.length === 0 ? (
                <Paper sx={{ p: 6, textAlign: 'center', borderRadius: 2 }}>
                    <PersonIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 2 }} />
                    <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy, mb: 1 }}>
                        No patients screened yet
                    </Typography>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, maxWidth: 400, mx: 'auto' }}>
                        {filterStatus !== 'ALL'
                            ? `No patients match the "${filterStatus.replace(/_/g, ' ').toLowerCase()}" filter. Try clearing the filter.`
                            : 'Patient screening data will appear here once the agent completes processing.'}
                    </Typography>
                </Paper>
            ) : (
                <Paper sx={{ overflow: 'hidden' }}>
                    <TableContainer sx={{ maxHeight: 600 }}>
                        <Table stickyHeader size="small">
                            <TableHead><TableRow>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Patient ID</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Status</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Score</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Age Group</TableCell>
                                <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>
                                    <ExplainableLabel term="PatientMatcher" variant="caption" sx={{ fontWeight: 700, fontSize: '0.75rem', color: 'text.primary' }}>Criteria Met</ExplainableLabel>
                                </TableCell>
                                <TableCell sx={{ width: 32 }} />
                            </TableRow></TableHead>
                            <TableBody>
                                {patients.map((p, i) => <PatientRow key={p.patient_id || i} patient={p} index={i} />)}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </Paper>
            )}

        </Box>
    );
}
