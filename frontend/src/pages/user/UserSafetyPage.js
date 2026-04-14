import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, LinearProgress, Alert, Tabs, Tab, CircularProgress,
} from '@mui/material';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import ShieldIcon from '@mui/icons-material/Shield';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import PersonIcon from '@mui/icons-material/Person';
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


const GRADE_CONFIG = [
    { label: 'Mild', color: '#10B981', bg: '#ECFDF5', icon: '1' },
    { label: 'Moderate', color: '#F59E0B', bg: '#FFFBEB', icon: '2' },
    { label: 'Severe', color: '#EF4444', bg: '#FEF2F2', icon: '3' },
    { label: 'Life-threatening', color: '#991B1B', bg: '#FEE2E2', icon: '4' },
    { label: 'Death', color: '#1F2937', bg: '#F3F4F6', icon: '5' },
];

function StatCard({ title, value, subtitle, icon, color, bgColor }) {
    return (
        <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${bgColor || PALETTE.borderLight}`, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: -8, right: -8, opacity: 0.08, transform: 'rotate(15deg)' }}>
                {React.cloneElement(icon, { sx: { fontSize: 80, color } })}
            </Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.65rem', letterSpacing: 1 }}>{title}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, color, my: 0.5 }}>{value}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Paper>
    );
}

export default function UserSafetyPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [detailTab, setDetailTab] = useState(0);
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { pipelineState, completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'safety_monitor', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    const isComplete = completedAgents.includes('safety_monitor');
    const isRunning = runningAgents.includes('safety_monitor');
    const isFlaggedReanalyzing = feedbackSent.safety_monitor === 'flagged' && !isComplete;

    let safetyData = getAgentOutput('safety_monitor');
    if (safetyData && !safetyData.adverse_events && pipelineState?.safety_data) {
        safetyData = { ...safetyData, ...pipelineState.safety_data, total_aes: (pipelineState.safety_data.adverse_events || []).length };
    }
    if ((!safetyData || !safetyData.status) && pipelineState?.safety_data) {
        const sd = pipelineState.safety_data;
        const aes = sd.adverse_events || [];
        if (aes.length > 0) {
            safetyData = {
                adverse_events: aes, total_aes: aes.length,
                sae_count: aes.filter(a => a.is_sae).length,
                susar_count: aes.filter(a => a.is_susar).length,
                safety_status: aes.some(a => a.is_sae) ? 'caution' : 'clear',
                labs: sd.labs || [], vitals: sd.vitals || [],
                grade_distribution: aes.reduce((acc, ae) => { const g = ae.ctcae_grade || 0; acc[`grade_${g}`] = (acc[`grade_${g}`] || 0) + 1; return acc; }, {}),
                status: 'synthesized',
            };
        }
    }

    const result = safetyData?.result || safetyData || {};
    const totalAEs = result.total_aes || result.ae_count || 0;
    const saeCount = result.sae_count || result.serious_aes || 0;
    const susarCount = result.susar_count || 0;
    const aeList = result.adverse_events || result.ae_list || [];
    const gradeDistribution = result.grade_distribution || result.ctcae_distribution || {};
    const safetySignals = result.safety_signals || [];
    const recommendations = result.recommendations || result.actions || [];

    const safetyStatusNorm = String(result.safety_status || '').toLowerCase();
    const statusSaysSignal = (() => {
        if (safetyStatusNorm.includes('alert')) return true;
        if (!safetyStatusNorm.includes('signal')) return false;
        if (safetyStatusNorm.includes('no_signal') || safetyStatusNorm.includes('no signal')) return false;
        return true;
    })();
    const hasSafetySignal = saeCount > 0 || safetySignals.length > 0 || statusSaysSignal;

    const gradeCounts = useMemo(() => GRADE_CONFIG.map((_, i) => {
        const g = i + 1;
        return gradeDistribution[`grade_${g}`] || gradeDistribution[`Grade ${g}`] || gradeDistribution[g] || 0;
    }), [gradeDistribution]);
    const maxGrade = Math.max(...gradeCounts, 1);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath]);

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Safety Monitoring</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>Analyzing adverse events and safety signals...</Typography>
            </Box>
        );
    }

    return (
        <Box>
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="safety_monitor" agentOutput={result}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.safety_monitor}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.safety_monitor} />
            <AgentReviewBar
                agentName="safety_monitor"
                isComplete={isComplete}
                feedbackSent={feedbackSent.safety_monitor}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.safety_monitor}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.safety_monitor}
                rerunCount={pipelineState?.rerun_counts?.safety_monitor || 0}
            />
            <AgentAuditBanner
                agentName="safety_monitor"
                rerunCount={pipelineState?.rerun_counts?.safety_monitor || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <AgentExplainer>
                <>
                    The safety monitor continuously scans for adverse events, safety signals, and concerning patterns.{' '}
                    <ExplainableLabel term="SAE">SAE</ExplainableLabel>
                    {' '}(Serious Adverse Event) and{' '}
                    <ExplainableLabel term="SUSAR">SUSAR</ExplainableLabel>
                    {' '}(Suspected Unexpected Serious Adverse Reaction) cases require immediate attention.
                </>
            </AgentExplainer>
            <AgentReasoningCard
                agentName="safety_monitor"
                reasoning={safetyData?.reasoning || safetyData?.result?.reasoning}
                action={autoAdvance.action}
                duration={safetyData?.duration_ms}
            />

            {autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath && (
                <Alert severity="success" sx={{ mb: 2 }}>
                    Approved — advancing to {autoAdvance.nextPageLabel} in a few seconds...
                </Alert>
            )}

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>Safety Monitoring</Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>Continuous pharmacovigilance by SafetyMonitor agent</Typography>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={6} sm={3}>
                    <StatCard title="Safety Status" value={hasSafetySignal ? 'SIGNAL' : 'CLEAR'}
                        subtitle={hasSafetySignal
                            ? (saeCount > 0
                                ? <>{saeCount} <ExplainableLabel term="SAE">SAE</ExplainableLabel>(s)</>
                                : safetySignals.length > 0
                                    ? `${safetySignals.length} safety signal(s)`
                                    : 'Review recommended')
                            : 'No active signals'}
                        icon={<HealthAndSafetyIcon />} color={hasSafetySignal ? PALETTE.error : PALETTE.success}
                        bgColor={hasSafetySignal ? '#FEE2E2' : '#ECFDF5'} />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard title={<>Total <ExplainableLabel term="AE">AEs</ExplainableLabel></>} value={totalAEs} subtitle={<>{susarCount} <ExplainableLabel term="SUSAR">SUSAR</ExplainableLabel>(s)</>}
                        icon={<WarningAmberIcon />} color={totalAEs > 5 ? '#F59E0B' : PALETTE.info} />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard title={<>Serious <ExplainableLabel term="AE">AEs</ExplainableLabel></>} value={saeCount} subtitle={saeCount > 0 ? <><ExplainableLabel term="DSMB">DSMB</ExplainableLabel> review needed</> : 'None'}
                        icon={<ErrorIcon />} color={saeCount > 0 ? PALETTE.error : PALETTE.success} />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard title="Patients Monitored" value={aeList.length > 0 ? new Set(aeList.map(a => a.patient_id)).size : '—'}
                        subtitle="Active monitoring" icon={<PersonIcon />} color={PALETTE.info} />
                </Grid>
            </Grid>

            <Grid container spacing={2.5}>
                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 2.5, borderRadius: 2 }}>
                        <Typography variant="subtitle2" fontWeight={700} mb={2} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <MonitorHeartIcon sx={{ fontSize: 16, color: PALETTE.error }} />
                            <ExplainableLabel term="CTCAE">CTCAE</ExplainableLabel> Severity
                        </Typography>
                        {GRADE_CONFIG.map((grade, i) => (
                            <Box key={i} sx={{ mb: 1.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.3 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <Chip label={`G${grade.icon}`} size="small" sx={{ width: 28, height: 22, fontSize: '0.65rem', fontWeight: 800, bgcolor: grade.bg, color: grade.color, borderRadius: 1 }} />
                                        <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{grade.label}</Typography>
                                    </Box>
                                    <Typography variant="body2" fontWeight={gradeCounts[i] > 0 ? 800 : 400} sx={{ color: gradeCounts[i] > 0 ? grade.color : 'text.secondary' }}>
                                        {gradeCounts[i]}
                                    </Typography>
                                </Box>
                                <LinearProgress variant="determinate" value={maxGrade > 0 ? (gradeCounts[i] / maxGrade) * 100 : 0}
                                    sx={{ height: 6, borderRadius: 3, bgcolor: '#F3F4F6', '& .MuiLinearProgress-bar': { bgcolor: grade.color, borderRadius: 3 } }} />
                            </Box>
                        ))}
                    </Paper>
                    {safetySignals.length > 0 && (
                        <Paper sx={{ p: 2.5, mt: 2, borderRadius: 2, border: `1px solid ${PALETTE.errorBorder}` }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={1.5} color={PALETTE.error} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <TrendingUpIcon sx={{ fontSize: 16 }} /> Safety Signals
                            </Typography>
                            {safetySignals.map((sig, i) => (
                                <Alert key={i} severity="warning" sx={{ mb: 1, py: 0, '& .MuiAlert-message': { fontSize: '0.75rem' } }}>
                                    {sig.description || sig.signal || sig}
                                </Alert>
                            ))}
                        </Paper>
                    )}
                </Grid>

                <Grid item xs={12} md={8}>
                    <Paper sx={{ borderRadius: 2 }}>
                        <Tabs value={detailTab} onChange={(_, v) => setDetailTab(v)}
                            sx={{ px: 2, borderBottom: `1px solid ${PALETTE.borderLight}`, minHeight: 40, '& .MuiTab-root': { minHeight: 40, fontSize: '0.8rem', textTransform: 'none', fontWeight: 600 } }}>
                            <Tab label={`Adverse Events (${aeList.length})`} />
                            <Tab label={`Recommendations (${Array.isArray(recommendations) ? recommendations.length : Object.keys(recommendations || {}).length})`} />
                        </Tabs>

                        {detailTab === 0 && (
                            <Box sx={{ p: 2, maxHeight: 480, overflowY: 'auto' }}>
                                {aeList.length === 0 ? (
                                    <Box sx={{ textAlign: 'center', py: 6 }}>
                                        <CheckCircleIcon sx={{ fontSize: 48, color: PALETTE.success, mb: 1 }} />
                                        <Typography variant="body1" fontWeight={600} color="text.secondary">No Adverse Events Recorded</Typography>
                                    </Box>
                                ) : aeList.map((ae, i) => (
                                    <Box key={i} sx={{
                                        p: 1.5, mb: 1, borderRadius: 1.5,
                                        borderLeft: `4px solid ${ae.is_sae ? PALETTE.error : ae.ctcae_grade >= 3 ? '#F59E0B' : '#10B981'}`,
                                        bgcolor: ae.is_sae ? '#FEF2F2' : 'rgba(0,0,0,0.015)',
                                    }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                                            <Typography variant="body2" fontWeight={700} sx={{ flex: 1 }}>{ae.ae_term || ae.meddra_pt || ae.description || <><ExplainableLabel term="AE">AE</ExplainableLabel> #{i + 1}</>}</Typography>
                                            {ae.is_sae && <Chip label={<ExplainableLabel term="SAE" sx={{ color: '#fff', fontSize: '0.6rem', fontWeight: 700 }}>SAE</ExplainableLabel>} size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: PALETTE.error, color: '#fff', fontWeight: 700 }} />}
                                            {ae.is_susar && <Chip label={<ExplainableLabel term="SUSAR" sx={{ color: '#fff', fontSize: '0.6rem', fontWeight: 700 }}>SUSAR</ExplainableLabel>} size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: '#FF6F00', color: '#fff', fontWeight: 700 }} />}
                                            {ae.ctcae_grade && <Chip label={`G${ae.ctcae_grade}`} size="small" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: GRADE_CONFIG[Math.min(ae.ctcae_grade - 1, 4)]?.bg, color: GRADE_CONFIG[Math.min(ae.ctcae_grade - 1, 4)]?.color }} />}
                                        </Box>
                                        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                                            {ae.patient_id && <Typography variant="caption" color="text.secondary"><strong>Patient:</strong> {ae.patient_id}</Typography>}
                                            {ae.severity && <Typography variant="caption" color="text.secondary"><strong>Severity:</strong> {ae.severity}</Typography>}
                                            {ae.relationship && <Typography variant="caption" color="text.secondary"><strong><ExplainableLabel term="Relatedness">Relatedness</ExplainableLabel>:</strong> {ae.relationship}</Typography>}
                                        </Box>
                                    </Box>
                                ))}
                            </Box>
                        )}

                        {detailTab === 1 && (
                            <Box sx={{ p: 2, maxHeight: 480, overflowY: 'auto' }}>
                                {(Array.isArray(recommendations) ? recommendations : Object.values(recommendations || {})).length === 0 ? (
                                    <Box sx={{ textAlign: 'center', py: 6 }}>
                                        <Typography variant="body1" fontWeight={600} color="text.secondary">No Recommendations Yet</Typography>
                                    </Box>
                                ) : (Array.isArray(recommendations) ? recommendations : Object.entries(recommendations).map(([k, v]) => ({ category: k, text: v }))).map((rec, i) => (
                                    <Alert key={i} severity="info" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                        {typeof rec === 'string' ? rec : `${rec.category || ''}: ${rec.text || rec.recommendation || JSON.stringify(rec)}`}
                                    </Alert>
                                ))}
                            </Box>
                        )}
                    </Paper>
                </Grid>
            </Grid>

        </Box>
    );
}
