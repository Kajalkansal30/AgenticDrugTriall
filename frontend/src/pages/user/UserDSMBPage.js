import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress,
} from '@mui/material';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import SupervisorAccountIcon from '@mui/icons-material/SupervisorAccount';
import AssessmentIcon from '@mui/icons-material/Assessment';
import GavelIcon from '@mui/icons-material/Gavel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';

function formatLabel(s) {
    if (s == null || s === '') return '—';
    return String(s).replace(/_/g, ' ');
}

function recommendationChipColor(rec) {
    const r = (rec || '').toLowerCase();
    if (r.includes('stop')) return { bgcolor: PALETTE.errorBg, color: PALETTE.error, border: PALETTE.errorBorder };
    if (r.includes('pause')) return { bgcolor: PALETTE.warningBg, color: PALETTE.warning, border: PALETTE.warningBorder };
    if (r.includes('consider')) return { bgcolor: PALETTE.warningBg, color: PALETTE.warning, border: PALETTE.warningBorder };
    if (r.includes('continue')) return { bgcolor: PALETTE.successBg, color: PALETTE.success, border: PALETTE.successBorder };
    return { bgcolor: PALETTE.bgAlt, color: PALETTE.slate, border: PALETTE.border };
}

export default function UserDSMBPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'dsmb_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('dsmb_agent');
    const isRunning = runningAgents.includes('dsmb_agent');
    const isFlaggedReanalyzing = feedbackSent.dsmb_agent === 'flagged' && !isComplete;
    const data = getAgentOutput('dsmb_agent') || {};
    const hasPayload = data && Object.keys(data).length > 0;
    const interimRaw = data.interim_summary ?? data.interim_analysis;
    const interim = interimRaw != null && typeof interimRaw === 'object' ? interimRaw : {};
    const interimAnalysisText = typeof interimRaw === 'string' ? interimRaw : null;

    const recommendation = data.recommendation || interim.futility_assessment || interim.recommendation;
    const riskBenefit = data.risk_benefit_assessment
        || (interim.efficacy_signal && interim.futility_assessment
            ? `Efficacy: ${formatLabel(interim.efficacy_signal)} · Futility: ${formatLabel(interim.futility_assessment)}`
            : interim.efficacy_signal || interim.futility_assessment);
    const safetySummary = interim.safety_summary || data.safety_summary;
    const meetingNotes = data.meeting_notes || data.statistical_notes;
    const voteOutcome = data.vote_outcome;

    const recStyles = recommendationChipColor(recommendation);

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
                    DSMB Review in Progress...
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    Preparing interim analysis and board recommendations...
                </Typography>
            </Box>
        );
    }

    if (data.status === 'awaiting_data' || (!hasPayload && !interim?.enrollment_status && !interimAnalysisText)) {
        return (
            <Box>
                {autoAdvance.shouldAutoAdvance && (
                    <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                        <strong>DSMB — Approved</strong>. Advancing...
                    </Alert>
                )}
                <ReviewModal
                    open={autoAdvance.shouldShowModal && !modalDismissed}
                    agentName="dsmb_agent"
                    agentOutput={data}
                    action={autoAdvance.action}
                    stopReason={autoAdvance.stopReason}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onReviewDetails={() => setModalDismissed(true)}
                    rerunning={rerunning.dsmb_agent}
                    isRerunComplete={autoAdvance.isRerunComplete}
                    flaggedNote={flaggedNotes.dsmb_agent}
                />
                <AgentReviewBar
                    agentName="dsmb_agent"
                    isComplete={isComplete}
                    feedbackSent={feedbackSent.dsmb_agent}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    rerunning={rerunning.dsmb_agent}
                    onOpenModal={() => setModalDismissed(false)}
                    flaggedNote={flaggedNotes.dsmb_agent}
                    rerunCount={pipelineState?.rerun_counts?.dsmb_agent || 0}
                />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <SupervisorAccountIcon sx={{ color: PALETTE.teal }} />
                    DSMB Review
                </Typography>
                <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                    Data Safety Monitoring Board — interim analysis and recommendations
                </Typography>
                <Paper sx={{ p: 3 }}>
                    <Alert severity="info" sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.9rem' } }}>
                        {data.message || 'Awaiting sufficient data for interim analysis.'}
                    </Alert>
                    {(data.required_data || []).length > 0 && (
                        <Box sx={{ mt: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.slate, mb: 1 }}>
                                Required data
                            </Typography>
                            {data.required_data.map((rd, i) => (
                                <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
                                    <Chip
                                        label={i + 1}
                                        size="small"
                                        sx={{
                                            minWidth: 24,
                                            height: 22,
                                            fontSize: '0.65rem',
                                            fontWeight: 700,
                                            bgcolor: PALETTE.warningBg,
                                            color: PALETTE.warning,
                                        }}
                                    />
                                    <Typography variant="body2">{rd}</Typography>
                                </Box>
                            ))}
                        </Box>
                    )}
                    {data.expected_trigger && (
                        <Box sx={{ mt: 2, p: 1.5, bgcolor: PALETTE.bgAlt, borderRadius: 1, border: `1px solid ${PALETTE.border}` }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>
                                Expected trigger
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{data.expected_trigger}</Typography>
                        </Box>
                    )}
                </Paper>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>DSMB Review — Approved</strong>. Advancing...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="dsmb_agent"
                agentOutput={data}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.dsmb_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.dsmb_agent}
            />
            <AgentReviewBar
                agentName="dsmb_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.dsmb_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.dsmb_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.dsmb_agent}
                rerunCount={pipelineState?.rerun_counts?.dsmb_agent || 0}
            />
            <AgentAuditBanner
                agentName="dsmb_agent"
                rerunCount={pipelineState?.rerun_counts?.dsmb_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                <SupervisorAccountIcon sx={{ color: PALETTE.teal }} />
                DSMB Review
            </Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                Data Safety Monitoring Board — interim analysis, risk–benefit, and formal outcomes
            </Typography>

            <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={12} sm={6}>
                    <Paper
                        sx={{
                            p: 2.5,
                            height: '100%',
                            border: `1px solid ${recStyles.border}`,
                            bgcolor: PALETTE.cardBg,
                        }}
                    >
                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate, letterSpacing: 0.5 }}>
                            RECOMMENDATION
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                            <GavelIcon sx={{ color: recStyles.color, fontSize: 28 }} />
                            <Chip
                                label={formatLabel(recommendation).toUpperCase()}
                                sx={{
                                    fontWeight: 800,
                                    fontSize: '0.75rem',
                                    bgcolor: recStyles.bgcolor,
                                    color: recStyles.color,
                                    border: `1px solid ${recStyles.border}`,
                                }}
                            />
                        </Box>
                    </Paper>
                </Grid>
                <Grid item xs={12} sm={6}>
                    <Paper
                        sx={{
                            p: 2.5,
                            height: '100%',
                            border: `1px solid ${PALETTE.tealBorder}`,
                            bgcolor: PALETTE.tealBg,
                        }}
                    >
                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate, letterSpacing: 0.5 }}>
                            RISK–BENEFIT ASSESSMENT
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mt: 1 }}>
                            <AssessmentIcon sx={{ color: PALETTE.teal, fontSize: 28, mt: 0.25 }} />
                            <Typography variant="body1" fontWeight={600} sx={{ color: PALETTE.navy, lineHeight: 1.5 }}>
                                {typeof riskBenefit === 'object' ? Object.entries(riskBenefit).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ') : formatLabel(riskBenefit)}
                            </Typography>
                        </Box>
                    </Paper>
                </Grid>
            </Grid>

            <Grid container spacing={2.5}>
                <Grid item xs={12} md={7}>
                    <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.border}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <AssessmentIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Interim analysis
                            </Typography>
                            {interim.efficacy_signal && (
                                <Chip
                                    label={formatLabel(interim.efficacy_signal)}
                                    size="small"
                                    sx={{ ml: 'auto', fontWeight: 700, bgcolor: PALETTE.infoBg, color: PALETTE.info }}
                                />
                            )}
                        </Box>
                        {interim.enrollment_status && (
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Enrollment</Typography>
                                <Typography variant="body2" sx={{ mt: 0.5, color: PALETTE.navy }}>{interim.enrollment_status}</Typography>
                            </Box>
                        )}
                        {interimAnalysisText && (
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Analysis narrative</Typography>
                                <Typography variant="body2" sx={{ mt: 0.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{interimAnalysisText}</Typography>
                            </Box>
                        )}
                        {interim.primary_endpoint_trend && (
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Primary endpoint trend</Typography>
                                <Typography variant="body2" sx={{ mt: 0.5, lineHeight: 1.6 }}>{interim.primary_endpoint_trend}</Typography>
                            </Box>
                        )}
                        {(interim.recommended_actions || []).length > 0 && (
                            <Box>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Recommended actions</Typography>
                                <Box component="ul" sx={{ m: 0, pl: 2.5, mt: 0.5 }}>
                                    {interim.recommended_actions.map((a, i) => (
                                        <Typography key={i} component="li" variant="body2" sx={{ mb: 0.5 }}>{a}</Typography>
                                    ))}
                                </Box>
                            </Box>
                        )}
                        {(interim.treatment_arms || []).length > 0 && (
                            <Box sx={{ mt: 2 }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Treatment arms (summary)</Typography>
                                {interim.treatment_arms.map((arm, i) => (
                                    <Paper
                                        key={i}
                                        variant="outlined"
                                        sx={{
                                            mt: 1,
                                            p: 1.5,
                                            borderColor: PALETTE.border,
                                            bgcolor: PALETTE.bgAlt,
                                        }}
                                    >
                                        <Typography variant="body2" fontWeight={700}>{arm.name || `Arm ${i + 1}`}</Typography>
                                        <Typography variant="caption" sx={{ color: PALETTE.slate, display: 'block', mt: 0.5 }}>
                                            n: {arm.n ?? '—'} · PCR−: {arm.pcr_negative ?? '—'} · SAE rate: {arm.sae_rate ?? '—'}
                                        </Typography>
                                    </Paper>
                                ))}
                            </Box>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={5}>
                    <Paper sx={{ p: 2.5, mb: 2.5, border: `1px solid ${PALETTE.border}` }}>
                        <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1.5 }}>
                            Safety summary
                        </Typography>
                        {safetySummary ? (
                            <Typography variant="body2" sx={{ lineHeight: 1.65, color: 'text.primary' }}>{safetySummary}</Typography>
                        ) : (
                            <Typography variant="body2" color="text.secondary">No safety narrative returned.</Typography>
                        )}
                    </Paper>

                    <Paper sx={{ p: 2.5, mb: 2.5, border: `1px solid ${PALETTE.border}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                            <SupervisorAccountIcon sx={{ color: PALETTE.slate, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Meeting summary
                            </Typography>
                        </Box>
                        {meetingNotes ? (
                            <Typography variant="body2" sx={{ lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{meetingNotes}</Typography>
                        ) : (
                            <Typography variant="body2" color="text.secondary">No meeting notes or statistical notes attached.</Typography>
                        )}
                    </Paper>

                    {voteOutcome != null && voteOutcome !== '' && (
                        <Paper
                            sx={{
                                p: 2.5,
                                border: `1px solid ${PALETTE.navyMuted}`,
                                bgcolor: PALETTE.bgAlt,
                            }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                <GavelIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                    Vote outcome
                                </Typography>
                            </Box>
                            <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
                                {typeof voteOutcome === 'object' ? Object.entries(voteOutcome).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ') : String(voteOutcome)}
                            </Typography>
                        </Paper>
                    )}
                </Grid>
            </Grid>
        </Box>
    );
}
