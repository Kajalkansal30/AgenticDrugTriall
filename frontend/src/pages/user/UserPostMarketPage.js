import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress,
} from '@mui/material';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import StorefrontIcon from '@mui/icons-material/Storefront';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import SecurityIcon from '@mui/icons-material/Security';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';

function StatCard({ title, value, subtitle, icon, color, bgColor }) {
    return (
        <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${bgColor || PALETTE.borderLight}`, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: -8, right: -8, opacity: 0.08, transform: 'rotate(15deg)' }}>
                {React.cloneElement(icon, { sx: { fontSize: 80, color } })}
            </Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.65rem', letterSpacing: 1 }}>{title}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, color, my: 0.5, fontSize: { xs: '1.75rem', sm: '2rem' }, wordBreak: 'break-word' }}>{value}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Paper>
    );
}

function evidenceChipColor(strength) {
    const s = (strength || '').toLowerCase();
    if (s === 'strong') return { bg: PALETTE.successBg, fg: PALETTE.success };
    if (s === 'moderate') return { bg: PALETTE.warningBg, fg: PALETTE.warning };
    if (s === 'weak') return { bg: PALETTE.slateMuted + '22', fg: PALETTE.slate };
    return { bg: PALETTE.tealBg, fg: PALETTE.teal };
}

export default function UserPostMarketPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'postmarket_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('postmarket_agent');
    const isRunning = runningAgents.includes('postmarket_agent');
    const isFlaggedReanalyzing = feedbackSent.postmarket_agent === 'flagged' && !isComplete;
    const raw = getAgentOutput('postmarket_agent');
    const data = raw?.result || raw || {};

    const surveillanceStatus = data.surveillance_status ?? data.status ?? '—';
    const signals = data.signal_detection || data.signals_detected || data.signals || [];
    const signalCount = Array.isArray(signals) ? signals.length : 0;
    const rems = data.rems_program || data.rems || {};
    const periodicReports = data.periodic_reports ?? data.psur_readiness;
    const labelUpdates = data.label_updates;
    const riskEval = data.risk_evaluation;
    const findings = data.surveillance_findings || data.findings;
    const recommendations = data.recommendations || data.recommended_actions;

    const findingsList = Array.isArray(findings)
        ? findings
        : findings
            ? [typeof findings === 'string' ? findings : JSON.stringify(findings)]
            : [];

    const recList = Array.isArray(recommendations)
        ? recommendations
        : recommendations && typeof recommendations === 'object'
            ? Object.entries(recommendations).map(([k, v]) => `${k}: ${v}`)
            : recommendations
                ? [String(recommendations)]
                : [];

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
                    Post-Market Surveillance in Progress...
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    FAERS signal review, REMS tracking, and periodic safety reporting
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>Post-Market Surveillance — Approved</strong>. Advancing...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="postmarket_agent"
                agentOutput={data}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.postmarket_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.postmarket_agent}
            />
            <AgentReviewBar
                agentName="postmarket_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.postmarket_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.postmarket_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.postmarket_agent}
                rerunCount={pipelineState?.rerun_counts?.postmarket_agent || 0}
            />
            <AgentAuditBanner
                agentName="postmarket_agent"
                rerunCount={pipelineState?.rerun_counts?.postmarket_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <StorefrontIcon sx={{ color: PALETTE.teal, fontSize: 28 }} />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>
                    Post-Market Surveillance
                </Typography>
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                Pharmacovigilance, signal detection, REMS, and labeling oversight
            </Typography>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={6} md={4}>
                    <StatCard
                        title="Surveillance status"
                        value={typeof surveillanceStatus === 'string' ? surveillanceStatus.replace(/_/g, ' ') : String(surveillanceStatus)}
                        subtitle="Pipeline / program state"
                        icon={<MonitorHeartIcon />}
                        color={PALETTE.teal}
                        bgColor={PALETTE.tealBg}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={4}>
                    <StatCard
                        title="Signals detected"
                        value={signalCount}
                        subtitle={signalCount ? 'Review signal line items below' : 'No new signals flagged'}
                        icon={<MonitorHeartIcon />}
                        color={signalCount > 0 ? PALETTE.error : PALETTE.success}
                        bgColor={signalCount > 0 ? PALETTE.errorBg : PALETTE.successBg}
                    />
                </Grid>
                <Grid item xs={12} sm={6} md={4}>
                    <StatCard
                        title="REMS program"
                        value={rems.status ? String(rems.status).replace(/_/g, ' ') : '—'}
                        subtitle={rems.details ? 'See REMS section' : 'Compliance overview'}
                        icon={<SecurityIcon />}
                        color={rems.status && String(rems.status).toLowerCase().includes('action') ? PALETTE.error : PALETTE.navy}
                        bgColor={rems.status && String(rems.status).toLowerCase().includes('action') ? PALETTE.errorBg : PALETTE.tealBg}
                    />
                </Grid>
            </Grid>

            <Grid container spacing={2.5}>
                {signals.length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${PALETTE.borderLight}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <MonitorHeartIcon sx={{ color: PALETTE.error, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                    Signal detection
                                </Typography>
                                <Chip label={signals.length} size="small" sx={{ ml: 'auto', fontWeight: 700, bgcolor: PALETTE.errorBg, color: PALETTE.error }} />
                            </Box>
                            <Grid container spacing={1.5}>
                                {signals.map((sig, i) => {
                                    const ev = evidenceChipColor(sig.strength_of_evidence);
                                    return (
                                        <Grid item xs={12} key={i}>
                                            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, borderColor: PALETTE.borderLight }}>
                                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 1 }}>
                                                    {sig.signal_type && (
                                                        <Chip size="small" label={String(sig.signal_type).replace(/_/g, ' ')} sx={{ fontWeight: 600, textTransform: 'capitalize' }} />
                                                    )}
                                                    {sig.data_source && (
                                                        <Chip size="small" variant="outlined" label={sig.data_source} sx={{ fontWeight: 600 }} />
                                                    )}
                                                    {sig.strength_of_evidence && (
                                                        <Chip size="small" label={sig.strength_of_evidence} sx={{ fontWeight: 700, bgcolor: ev.bg, color: ev.fg }} />
                                                    )}
                                                </Box>
                                                <Typography variant="body2" sx={{ color: PALETTE.slate, mb: sig.recommended_action ? 1 : 0 }}>
                                                    {sig.description || sig.signal || JSON.stringify(sig)}
                                                </Typography>
                                                {sig.recommended_action && (
                                                    <Typography variant="caption" fontWeight={600} sx={{ color: PALETTE.navy }}>
                                                        Recommended: {String(sig.recommended_action).replace(/_/g, ' ')}
                                                    </Typography>
                                                )}
                                            </Paper>
                                        </Grid>
                                    );
                                })}
                            </Grid>
                        </Paper>
                    </Grid>
                )}

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2, height: '100%', border: `1px solid ${PALETTE.borderLight}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <MonitorHeartIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Surveillance findings
                            </Typography>
                        </Box>
                        {riskEval != null && riskEval !== '' && (
                            <Box sx={{ mb: 2, p: 1.5, borderRadius: 1.5, bgcolor: PALETTE.tealBg }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navy }}>Risk evaluation</Typography>
                                <Typography variant="body2" sx={{ color: PALETTE.slate, mt: 0.5 }}>
                                    {typeof riskEval === 'string' ? riskEval : JSON.stringify(riskEval, null, 2)}
                                </Typography>
                            </Box>
                        )}
                        {findingsList.length > 0 ? (
                            findingsList.map((f, i) => (
                                <Alert key={i} severity="info" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.85rem' } }}>
                                    {f}
                                </Alert>
                            ))
                        ) : (
                            <Typography variant="body2" color="text.secondary">
                                {signalCount > 0 ? 'See signal cards above for detailed findings.' : 'No structured findings returned for this run.'}
                            </Typography>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2, height: '100%', border: `1px solid ${PALETTE.borderLight}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <StorefrontIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Recommendations
                            </Typography>
                        </Box>
                        {recList.length > 0 ? (
                            recList.map((r, i) => (
                                <Alert key={i} severity="success" sx={{ mb: 1, bgcolor: PALETTE.successBg, color: PALETTE.success, '& .MuiAlert-icon': { color: PALETTE.success }, '& .MuiAlert-message': { fontSize: '0.85rem' } }}>
                                    {r}
                                </Alert>
                            ))
                        ) : (
                            signals.filter((s) => s.recommended_action).map((sig, i) => (
                                <Alert key={i} severity="warning" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.85rem' } }}>
                                    {String(sig.recommended_action).replace(/_/g, ' ')}
                                    {sig.description ? ` — ${sig.description}` : ''}
                                </Alert>
                            ))
                        )}
                        {!recList.length && !signals.some((s) => s.recommended_action) && (
                            <Typography variant="body2" color="text.secondary">No explicit recommendations in agent output.</Typography>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${PALETTE.borderLight}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <SecurityIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                REMS & periodic reporting
                            </Typography>
                        </Box>
                        {rems && (rems.status || rems.details) ? (
                            <>
                                {rems.status && (
                                    <Chip label={String(rems.status).replace(/_/g, ' ')} sx={{ mb: 1.5, fontWeight: 700, bgcolor: PALETTE.tealBg, color: PALETTE.teal }} />
                                )}
                                {rems.details && (
                                    <Typography variant="body2" sx={{ color: PALETTE.slate }}>{rems.details}</Typography>
                                )}
                            </>
                        ) : (
                            <Typography variant="body2" color="text.secondary">No REMS payload in output.</Typography>
                        )}
                        {periodicReports != null && periodicReports !== '' && (
                            <Box sx={{ mt: 2, pt: 2, borderTop: `1px solid ${PALETTE.borderLight}` }}>
                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Periodic reports / PSUR</Typography>
                                <Typography variant="body2" sx={{ mt: 0.5, color: PALETTE.navy }}>
                                    {typeof periodicReports === 'string' ? periodicReports : JSON.stringify(periodicReports)}
                                </Typography>
                            </Box>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${PALETTE.borderLight}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <SecurityIcon sx={{ color: PALETTE.error, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Label updates
                            </Typography>
                        </Box>
                        {labelUpdates == null || labelUpdates === '' ? (
                            <Typography variant="body2" color="text.secondary">No labeling changes proposed.</Typography>
                        ) : Array.isArray(labelUpdates) ? (
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                {labelUpdates.map((u, i) => (
                                    <Chip key={i} label={typeof u === 'string' ? u : JSON.stringify(u)} sx={{ fontWeight: 600, bgcolor: PALETTE.warningBg, color: PALETTE.warning }} />
                                ))}
                            </Box>
                        ) : (
                            <Typography variant="body2" sx={{ color: PALETTE.slate }}>{String(labelUpdates)}</Typography>
                        )}
                    </Paper>
                </Grid>
            </Grid>
        </Box>
    );
}
