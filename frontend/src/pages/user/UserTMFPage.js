import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress, LinearProgress,
} from '@mui/material';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import FolderSpecialIcon from '@mui/icons-material/FolderSpecial';
import DescriptionIcon from '@mui/icons-material/Description';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';

function normalizeCompleteness(raw) {
    if (raw == null || Number.isNaN(Number(raw))) return null;
    const n = Number(raw);
    return n <= 1 ? n * 100 : n;
}

function docZone(d) {
    return d.zone || d.tmf_zone || 'Unclassified';
}

function docName(d) {
    return d.name || d.document_name || 'Untitled';
}

function docStatus(d) {
    return (d.status || 'unknown').toLowerCase();
}

const STATUS_CHIP = {
    filed: { label: 'Filed', color: PALETTE.success, bg: PALETTE.successBg },
    complete: { label: 'Complete', color: PALETTE.success, bg: PALETTE.successBg },
    present: { label: 'Present', color: PALETTE.success, bg: PALETTE.successBg },
    pending_review: { label: 'Pending review', color: PALETTE.warning, bg: PALETTE.warningBg },
    pending: { label: 'Pending', color: PALETTE.warning, bg: PALETTE.warningBg },
    missing: { label: 'Missing', color: PALETTE.error, bg: PALETTE.errorBg },
    unknown: { label: 'Unknown', color: PALETTE.slate, bg: PALETTE.bgAlt },
};

export default function UserTMFPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'tmf_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('tmf_agent');
    const isRunning = runningAgents.includes('tmf_agent');
    const isFlaggedReanalyzing = feedbackSent.tmf_agent === 'flagged' && !isComplete;
    const raw = getAgentOutput('tmf_agent');
    const data = raw && typeof raw === 'object' ? raw : {};

    const completenessPct = normalizeCompleteness(
        data.completeness_score ?? data.completeness
    );
    const documents = data.documents?.length ? data.documents : (data.indexed || []);
    const totalDocuments = data.total_documents ?? documents.length;
    const missingList = data.missing_documents?.length ? data.missing_documents : (data.missing || []);
    const missingCount = typeof data.missing_count === 'number' ? data.missing_count : missingList.length;

    const zoneOrder = useMemo(() => {
        if (Array.isArray(data.zones) && data.zones.length > 0) {
            return data.zones.map((z) => (typeof z === 'string' ? z : z.name || z.zone || z.tmf_zone || String(z)));
        }
        const set = new Set(documents.map(docZone));
        return [...set].sort((a, b) => a.localeCompare(b));
    }, [data.zones, documents]);

    const byZone = useMemo(() => {
        const m = {};
        documents.forEach((d) => {
            const z = docZone(d);
            if (!m[z]) m[z] = [];
            m[z].push(d);
        });
        return m;
    }, [documents]);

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
                    Building Trial Master File...
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    Indexing documents and checking DIA TMF reference zones...
                </Typography>
            </Box>
        );
    }

    const barValue = completenessPct != null ? Math.min(100, Math.max(0, completenessPct)) : 0;
    const barColor = barValue >= 70 ? PALETTE.success : barValue >= 40 ? PALETTE.warning : PALETTE.error;

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>Trial Master File — Approved</strong>. Advancing...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="tmf_agent"
                agentOutput={data}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.tmf_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.tmf_agent}
            />
            <AgentReviewBar
                agentName="tmf_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.tmf_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.tmf_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.tmf_agent}
                rerunCount={pipelineState?.rerun_counts?.tmf_agent || 0}
            />
            <AgentAuditBanner
                agentName="tmf_agent"
                rerunCount={pipelineState?.rerun_counts?.tmf_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <FolderSpecialIcon sx={{ color: PALETTE.teal, fontSize: 28 }} />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>
                    Trial Master File
                </Typography>
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                TMF completeness, document index, and missing essentials (tmf_agent)
            </Typography>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={4}>
                    <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.tealBorder}` }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600} letterSpacing={0.5}>
                            COMPLETENESS
                        </Typography>
                        <Typography variant="h3" fontWeight={800} sx={{ color: PALETTE.teal, my: 0.5 }}>
                            {completenessPct != null ? `${completenessPct.toFixed(0)}%` : '—'}
                        </Typography>
                        {completenessPct != null && (
                            <LinearProgress
                                variant="determinate"
                                value={barValue}
                                sx={{
                                    height: 8,
                                    borderRadius: 4,
                                    bgcolor: 'rgba(0,0,0,0.06)',
                                    '& .MuiLinearProgress-bar': { borderRadius: 4, bgcolor: barColor },
                                }}
                            />
                        )}
                        <Typography variant="caption" sx={{ color: PALETTE.slate, display: 'block', mt: 1 }}>
                            Inspection readiness score
                        </Typography>
                    </Paper>
                </Grid>
                <Grid item xs={12} sm={4}>
                    <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.borderLight}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                            <DescriptionIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                            <Typography variant="caption" color="text.secondary" fontWeight={600} letterSpacing={0.5}>
                                TOTAL DOCUMENTS
                            </Typography>
                        </Box>
                        <Typography variant="h3" fontWeight={800} sx={{ color: PALETTE.navy }}>
                            {totalDocuments}
                        </Typography>
                        <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                            Indexed in the TMF model
                        </Typography>
                    </Paper>
                </Grid>
                <Grid item xs={12} sm={4}>
                    <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.errorBorder}` }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={600} letterSpacing={0.5}>
                            MISSING
                        </Typography>
                        <Typography variant="h3" fontWeight={800} sx={{ color: PALETTE.error, my: 0.5 }}>
                            {missingCount}
                        </Typography>
                        <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                            Essential gaps to resolve
                        </Typography>
                    </Paper>
                </Grid>
            </Grid>

            {missingList.length > 0 && (
                <Alert severity="warning" sx={{ mb: 2, '& .MuiAlert-message': { width: '100%' } }}>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
                        Missing documents
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                        {missingList.map((item, i) => (
                            <Chip
                                key={i}
                                size="small"
                                label={typeof item === 'string' ? item : item.name || item.document_name || JSON.stringify(item)}
                                sx={{ bgcolor: PALETTE.errorBg, color: PALETTE.error, fontWeight: 600 }}
                            />
                        ))}
                    </Box>
                </Alert>
            )}

            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                <DescriptionIcon sx={{ fontSize: 22, color: PALETTE.teal }} />
                Documents by zone
            </Typography>

            {(zoneOrder.length ? zoneOrder : Object.keys(byZone).sort((a, b) => a.localeCompare(b))).map((zone) => {
                const docs = byZone[zone] || [];
                return (
                    <Paper key={zone} sx={{ p: 2, mb: 2, border: `1px solid ${PALETTE.border}` }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                            <FolderSpecialIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, flex: 1 }}>
                                {zone}
                            </Typography>
                            <Chip label={`${docs.length} doc${docs.length === 1 ? '' : 's'}`} size="small" sx={{ fontWeight: 700, bgcolor: PALETTE.tealBg, color: PALETTE.teal }} />
                        </Box>
                        {docs.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">No documents in this zone.</Typography>
                        ) : (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                {docs.map((d, idx) => {
                                    const st = docStatus(d);
                                    const cfg = STATUS_CHIP[st] || STATUS_CHIP.unknown;
                                    const isFiled = st === 'filed' || st === 'complete' || st === 'present';
                                    return (
                                        <Box
                                            key={idx}
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 1.5,
                                                py: 1,
                                                px: 1.5,
                                                borderRadius: 1,
                                                bgcolor: PALETTE.bgAlt,
                                                border: `1px solid ${PALETTE.borderLight}`,
                                            }}
                                        >
                                            {isFiled ? (
                                                <CheckCircleIcon sx={{ fontSize: 18, color: PALETTE.success }} />
                                            ) : (
                                                <DescriptionIcon sx={{ fontSize: 18, color: PALETTE.slateMuted }} />
                                            )}
                                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                                <Typography variant="body2" fontWeight={600} noWrap>
                                                    {docName(d)}
                                                </Typography>
                                                {(d.tmf_artifact || d.artifact) && (
                                                    <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                                                        {d.tmf_artifact || d.artifact}
                                                    </Typography>
                                                )}
                                            </Box>
                                            <Chip label={cfg.label} size="small" sx={{ fontWeight: 700, color: cfg.color, bgcolor: cfg.bg }} />
                                        </Box>
                                    );
                                })}
                            </Box>
                        )}
                    </Paper>
                );
            })}
        </Box>
    );
}
