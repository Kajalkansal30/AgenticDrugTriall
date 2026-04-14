import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import GavelIcon from '@mui/icons-material/Gavel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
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

/** Wraps eConsent, ICH-GCP, and standalone GCP in ExplainableLabel within plain strings. */
function renderWithExplainableTerms(text) {
    if (typeof text !== 'string') return text;
    const pattern = /(ICH-GCP|eConsent|(?<![\w-])GCP(?!\w))/gi;
    const parts = text.split(pattern);
    if (parts.length === 1) return text;
    return parts.map((part, idx) => {
        if (!part) return null;
        const lower = part.toLowerCase();
        if (lower === 'econsent') {
            return <ExplainableLabel key={idx} term="eConsent">{part}</ExplainableLabel>;
        }
        if (lower === 'ich-gcp') {
            return <ExplainableLabel key={idx} term="ICH-GCP">{part}</ExplainableLabel>;
        }
        if (lower === 'gcp') {
            return <ExplainableLabel key={idx} term="GCP">{part}</ExplainableLabel>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
}

const METRIC_SUBTITLE_BY_KEY = {
    patients_ready: 'Patients who passed screening and are ready for consent',
    estimated_enrollment_date: 'Target window for completing initial enrollments at your site',
    consent_type: 'How informed consent will be captured (electronic vs paper)',
};

export default function UserEnrollmentPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'enrollment_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('enrollment_agent');
    const isRunning = runningAgents.includes('enrollment_agent');
    const result = getAgentOutput('enrollment_agent');

    const data = (result && Object.keys(result).length > 0) ? result : null;

    const packets = data?.enrollment_packets || [];
    const metrics = data?.metrics || {};

    const isFlaggedReanalyzing = feedbackSent.enrollment_agent === 'flagged' && !isComplete;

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Preparing Enrollment</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>Building enrollment packets and consent forms...</Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}><strong>Enrollment — Approved</strong>. Advancing...</Alert>
            )}
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="enrollment_agent" agentOutput={data}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.enrollment_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.enrollment_agent} />
            <AgentReviewBar
                agentName="enrollment_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.enrollment_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.enrollment_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.enrollment_agent}
                rerunCount={pipelineState?.rerun_counts?.enrollment_agent || 0}
            />
            <AgentAuditBanner
                agentName="enrollment_agent"
                rerunCount={pipelineState?.rerun_counts?.enrollment_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <AgentExplainer>
                Enrollment packets contain the consent forms and visit schedules for each eligible patient. Verify that consent templates match your IRB-approved version and visit dates are feasible for your site.
            </AgentExplainer>

            <AgentReasoningCard
                agentName="enrollment_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>Enrollment</Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                <ExplainableLabel term="eConsent">eConsent</ExplainableLabel>
                {' '}management, visit scheduling, and enrollment tracking aligned with{' '}
                <ExplainableLabel term="ICH-GCP">ICH-GCP</ExplainableLabel>
            </Typography>

            {!data ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <HowToRegIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No enrollment data available</Typography>
                </Paper>
            ) : (
                <>
                    {Object.keys(metrics).length > 0 && (
                        <Grid container spacing={2} sx={{ mb: 2.5 }}>
                            {Object.entries(metrics).map(([key, val]) => (
                                <Grid item xs={6} md={3} key={key}>
                                    <Paper sx={{ p: 2, textAlign: 'center' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                            {key.replace(/_/g, ' ').toUpperCase()}
                                        </Typography>
                                        {METRIC_SUBTITLE_BY_KEY[key] && (
                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25, lineHeight: 1.35, fontSize: '0.65rem', opacity: 0.92 }}>
                                                {METRIC_SUBTITLE_BY_KEY[key]}
                                            </Typography>
                                        )}
                                        {!METRIC_SUBTITLE_BY_KEY[key] && (
                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25, lineHeight: 1.35, fontSize: '0.65rem', opacity: 0.85 }}>
                                                Enrollment metric from the agent output
                                            </Typography>
                                        )}
                                        <Typography variant="h5" fontWeight={700} sx={{ mt: 0.75 }}>
                                            {typeof val === 'number' ? val : renderWithExplainableTerms(String(val))}
                                        </Typography>
                                    </Paper>
                                </Grid>
                            ))}
                        </Grid>
                    )}

                    <Paper sx={{ p: 2.5, mb: 2.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <AssignmentTurnedInIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}>Enrollment Packets ({packets.length})</Typography>
                        </Box>
                        {packets.length > 0 ? (
                            <TableContainer>
                                <Table size="small">
                                    <TableHead><TableRow>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Patient ID</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Consent Template</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Visit Date</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Visit Type</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Notes</TableCell>
                                    </TableRow></TableHead>
                                    <TableBody>
                                        {packets.map((pkt, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{pkt.patient_id}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{renderWithExplainableTerms(String(pkt.consent_template || ''))}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        <CalendarMonthIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                                        {pkt.proposed_visit_date || 'TBD'}
                                                    </Box>
                                                </TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{pkt.visit_type || 'Screening'}</TableCell>
                                                <TableCell>
                                                    {pkt.site_instructions && (
                                                        <Typography variant="caption" sx={{ display: 'block', mb: 0.5, color: PALETTE.slate, fontSize: '0.7rem' }}>{pkt.site_instructions}</Typography>
                                                    )}
                                                    {(pkt.special_requirements || []).map((r, j) => (
                                                        <Chip key={j} label={r} size="small" sx={{ mr: 0.5, mb: 0.5, height: 20, fontSize: '0.65rem', bgcolor: PALETTE.warningBg, color: PALETTE.warning }} />
                                                    ))}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        ) : <Typography variant="body2" color="text.secondary">No enrollment packets generated.</Typography>}
                    </Paper>

                    {data.compliance_notes && (
                        <Accordion
                            defaultExpanded
                            disableGutters
                            elevation={0}
                            sx={{
                                mb: 0,
                                border: `1px solid ${PALETTE.infoBorder}`,
                                borderRadius: 1,
                                '&:before': { display: 'none' },
                                overflow: 'hidden',
                            }}
                        >
                            <AccordionSummary expandIcon={<ExpandMoreIcon sx={{ color: PALETTE.slateMuted }} />}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <GavelIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Compliance Notes</Typography>
                                </Box>
                            </AccordionSummary>
                            <AccordionDetails sx={{ pt: 0, px: 2, pb: 2 }}>
                                {Array.isArray(data.compliance_notes)
                                    ? data.compliance_notes.map((n, i) => (
                                        <Alert key={i} severity="info" sx={{ mb: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                            {renderWithExplainableTerms(String(n))}
                                        </Alert>
                                    ))
                                    : <Typography variant="body2">{renderWithExplainableTerms(String(data.compliance_notes))}</Typography>}
                            </AccordionDetails>
                        </Accordion>
                    )}
                </>
            )}

        </Box>
    );
}
