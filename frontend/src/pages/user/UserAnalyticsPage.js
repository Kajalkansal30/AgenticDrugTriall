import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    LinearProgress,
} from '@mui/material';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import AssessmentIcon from '@mui/icons-material/Assessment';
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

function formatStatCardLabel(key) {
    const text = key.replace(/_/g, ' ');
    if (key === 'screen_failure_rate') {
        return (
            <ExplainableLabel term="Screen Failure Rate" variant="overline" sx={{ fontSize: '0.65rem', letterSpacing: 0.5, fontWeight: 700 }}>
                Screen Failure Rate
            </ExplainableLabel>
        );
    }
    return text;
}

function formatMetricValue(val) {
    if (val == null) return '—';
    if (typeof val === 'number') {
        if (val > 0 && val < 1) return `${(val * 100).toFixed(1)}%`;
        return val.toLocaleString();
    }
    return String(val);
}

function StatMetricCard({ label, value, icon: Icon, accent }) {
    return (
        <Paper sx={{ p: 2.5, height: '100%', border: `1px solid ${PALETTE.borderLight}`, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: 8, right: 8, opacity: 0.12 }}>
                {Icon && <Icon sx={{ fontSize: 56, color: accent || PALETTE.teal }} />}
            </Box>
            <Typography component="div" variant="overline" sx={{ color: PALETTE.slate, fontWeight: 700, fontSize: '0.65rem', letterSpacing: 0.5 }}>
                {label}
            </Typography>
            <Typography variant="h4" fontWeight={800} sx={{ mt: 0.5, color: accent || PALETTE.navy }}>
                {formatMetricValue(value)}
            </Typography>
        </Paper>
    );
}

function KeyValueRows({ obj, emptyLabel }) {
    const entries = obj && typeof obj === 'object' ? Object.entries(obj) : [];
    if (entries.length === 0) {
        return <Typography variant="body2" color="text.secondary">{emptyLabel}</Typography>;
    }
    return (
        <Box>
            {entries.map(([k, v]) => (
                <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                    <Typography variant="body2" color="text.secondary" fontWeight={600} sx={{ textTransform: 'capitalize' }}>
                        {k.replace(/_/g, ' ')}
                    </Typography>
                    <Typography variant="body2" fontWeight={600} sx={{ textAlign: 'right', color: PALETTE.navy }}>
                        {typeof v === 'object' ? (Array.isArray(v) ? v.join(', ') : Object.entries(v).map(([k2, v2]) => `${k2.replace(/_/g, ' ')}: ${v2}`).join(' · ')) : formatMetricValue(v)}
                    </Typography>
                </Box>
            ))}
        </Box>
    );
}

export default function UserAnalyticsPage() {
    const { trialId } = useParams();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'analytics_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    const isComplete = completedAgents.includes('analytics_agent');
    const isRunning = runningAgents.includes('analytics_agent');
    const isFlaggedReanalyzing = feedbackSent.analytics_agent === 'flagged' && !isComplete;
    const data = getAgentOutput('analytics_agent') || {};

    const summaryStatistics = data.summary_statistics || data.summary_stats || {};
    const endpointAnalysis = data.endpoint_analysis || {};
    const powerAnalysis = data.power_analysis || {};
    const interimResults = data.interim_results ?? data.interim_data ?? null;
    const visualizations = data.visualizations || [];
    const csrSections = data.csr_sections || data.csr_sections_ready || [];
    const csrReadinessPayload = data.csr_readiness || data.csr_readiness_progress;
    const csrReadyFromList = csrSections.filter((sec) => {
        if (typeof sec === 'string') return false;
        const status = sec.status;
        return status === 'ready' || status === 'generated';
    }).length;
    const csrTotalFromList = csrSections.length;
    const csrReadySections = csrReadinessPayload?.ready_sections ?? csrReadinessPayload?.ready ?? csrReadinessPayload?.sections_ready ?? csrReadyFromList;
    const csrTotalSections = csrReadinessPayload?.total_sections ?? csrReadinessPayload?.total ?? csrReadinessPayload?.sections_total ?? csrTotalFromList;
    const tlfs = data.tlfs || data.tlf_summary || [];
    const kpis = data.kpis || {};

    const statCards = useMemo(() => {
        const fromSummary = summaryStatistics && typeof summaryStatistics === 'object' ? Object.entries(summaryStatistics) : [];
        if (fromSummary.length > 0) {
            return fromSummary.slice(0, 4).map(([k, v]) => ({
                label: formatStatCardLabel(k),
                value: v,
                icon: AnalyticsIcon,
                accent: PALETTE.teal,
            }));
        }
        const order = [
            ['patients_enrolled', kpis.patients_enrolled],
            ['enrollment_target', kpis.enrollment_target],
            ['screen_failure_rate', kpis.screen_failure_rate],
            ['data_completeness', kpis.data_completeness],
            ['total_aes', kpis.total_aes],
            ['sae_count', kpis.sae_count],
            ['patients_screened', kpis.patients_screened],
            ['enrollment_velocity', kpis.enrollment_velocity],
        ];
        return order
            .filter(([, v]) => v != null && v !== '')
            .slice(0, 4)
            .map(([k, v]) => ({
                label: formatStatCardLabel(k),
                value: v,
                icon: TrendingUpIcon,
                accent: PALETTE.navy,
            }));
    }, [summaryStatistics, kpis]);

    const primaryEndpoints = endpointAnalysis.primary
        || endpointAnalysis.primary_endpoints
        || (endpointAnalysis.primary_endpoint ? [endpointAnalysis.primary_endpoint] : []);
    const secondaryEndpoints = endpointAnalysis.secondary
        || endpointAnalysis.secondary_endpoints
        || [];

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Generating Trial Analytics...</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    {loading ? 'Loading pipeline state...' : (
                        <>
                            Statistical summaries, endpoints, and{' '}
                            <ExplainableLabel term="TLF">TLFs</ExplainableLabel>
                            ...
                        </>
                    )}
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>Trial Analytics — Approved</strong>. Advancing...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="analytics_agent"
                agentOutput={data}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.analytics_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.analytics_agent}
            />
            <AgentReviewBar
                agentName="analytics_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.analytics_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.analytics_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.analytics_agent}
                rerunCount={pipelineState?.rerun_counts?.analytics_agent || 0}
            />
            <AgentAuditBanner
                agentName="analytics_agent"
                rerunCount={pipelineState?.rerun_counts?.analytics_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <AgentExplainer>
                This page presents trial analytics including key performance indicators, endpoint analysis, and clinical study report (
                <ExplainableLabel term="CSR">CSR</ExplainableLabel>
                ) readiness. <ExplainableLabel term="TLF">TLFs</ExplainableLabel>
                {' '}(Tables, Listings, Figures) track the statistical outputs required for submission.
            </AgentExplainer>

            <AgentReasoningCard
                agentName="analytics_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                <AnalyticsIcon sx={{ color: PALETTE.teal }} />
                Trial Analytics
            </Typography>
            <Typography component="div" variant="body2" sx={{ color: PALETTE.slate, mb: 3, lineHeight: 1.65 }}>
                Summary statistics, endpoint analysis, power and interim results,{' '}
                <ExplainableLabel term="TLF">TLFs</ExplainableLabel>, and{' '}
                <ExplainableLabel term="CSR">CSR</ExplainableLabel> draft sections. Regulatory packages often combine{' '}
                <ExplainableLabel term="CDISC">CDISC</ExplainableLabel>,{' '}
                <ExplainableLabel term="SDTM">SDTM</ExplainableLabel>, and{' '}
                <ExplainableLabel term="ADaM">ADaM</ExplainableLabel> tabulations with TLF outputs.
            </Typography>

            {statCards.length > 0 && (
                <Grid container spacing={2} sx={{ mb: 2.5 }}>
                    {statCards.map((c, idx) => (
                        <Grid item xs={6} md={3} key={`stat-metric-${idx}`}>
                            <StatMetricCard label={c.label} value={c.value} icon={c.icon} accent={c.accent} />
                        </Grid>
                    ))}
                </Grid>
            )}

            <Grid container spacing={2.5}>
                {(Object.keys(summaryStatistics).length > 0 || Object.keys(kpis).length > 0) && (
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, height: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <AssessmentIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Summary statistics</Typography>
                            </Box>
                            {Object.keys(summaryStatistics).length > 0 ? (
                                <KeyValueRows obj={summaryStatistics} emptyLabel="No summary statistics." />
                            ) : (
                                <KeyValueRows obj={kpis} emptyLabel="No KPIs returned." />
                            )}
                        </Paper>
                    </Grid>
                )}

                {(primaryEndpoints.length > 0 || secondaryEndpoints.length > 0 || Object.keys(endpointAnalysis).length > 0) && (
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, height: '100%' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <TrendingUpIcon sx={{ color: PALETTE.success, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Endpoint analysis</Typography>
                            </Box>
                            {primaryEndpoints.length > 0 && (
                                <Box sx={{ mb: 2 }}>
                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navy }}>Primary</Typography>
                                    {primaryEndpoints.map((ep, i) => {
                                        const name = typeof ep === 'string'
                                            ? ep
                                            : (ep.description || ep.endpoint || ep.name || `Primary endpoint ${i + 1}`);
                                        const result = typeof ep === 'object' && ep?.result != null ? formatMetricValue(ep.result) : null;
                                        const pVal = typeof ep === 'object' && ep?.p_value != null ? formatMetricValue(ep.p_value) : null;
                                        const interpretation = typeof ep === 'object'
                                            ? (ep.interpretation || ep.conclusion || ep.summary || ep.interpretation_text)
                                            : null;
                                        return (
                                            <Paper
                                                key={i}
                                                elevation={0}
                                                sx={{
                                                    p: 2,
                                                    mt: 1,
                                                    border: `1px solid ${PALETTE.borderLight}`,
                                                    bgcolor: PALETTE.cardBg,
                                                }}
                                            >
                                                <Typography variant="subtitle2" fontWeight={800} sx={{ color: PALETTE.navy }}>
                                                    {name}
                                                </Typography>
                                                {result != null && (
                                                    <Typography variant="body2" sx={{ mt: 1, fontWeight: 700, color: PALETTE.navy }}>
                                                        Result: {result}
                                                    </Typography>
                                                )}
                                                {pVal != null && (
                                                    <Typography variant="body2" sx={{ mt: 0.75, color: PALETTE.slate }}>
                                                        p-value: {pVal}
                                                    </Typography>
                                                )}
                                                {interpretation && (
                                                    <Typography variant="body2" sx={{ mt: 1.25, color: PALETTE.slateMuted, lineHeight: 1.55 }}>
                                                        {interpretation}
                                                    </Typography>
                                                )}
                                                {typeof ep === 'object' && result == null && pVal == null && !interpretation && (
                                                    <Typography variant="caption" sx={{ mt: 1, display: 'block', color: PALETTE.slate }}>
                                                        No quantitative result returned for this endpoint.
                                                    </Typography>
                                                )}
                                            </Paper>
                                        );
                                    })}
                                </Box>
                            )}
                            {secondaryEndpoints.length > 0 && (
                                <Box>
                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate }}>Secondary</Typography>
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                                        {secondaryEndpoints.map((ep, i) => (
                                            <Chip
                                                key={i}
                                                label={typeof ep === 'string' ? ep : (ep.label || ep.endpoint || ep.name || `Endpoint ${i + 1}`)}
                                                size="small"
                                                sx={{ bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 600 }}
                                            />
                                        ))}
                                    </Box>
                                </Box>
                            )}
                            {primaryEndpoints.length === 0 && secondaryEndpoints.length === 0 && (
                                <KeyValueRows obj={endpointAnalysis} emptyLabel="No structured endpoint analysis." />
                            )}
                        </Paper>
                    </Grid>
                )}

                {Object.keys(powerAnalysis).length > 0 && (
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.infoBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <AnalyticsIcon sx={{ color: PALETTE.info, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Power analysis</Typography>
                            </Box>
                            <KeyValueRows obj={powerAnalysis} emptyLabel="No power analysis." />
                        </Paper>
                    </Grid>
                )}

                {interimResults != null && (Array.isArray(interimResults) ? interimResults.length > 0 : typeof interimResults !== 'object' || Object.keys(interimResults).length > 0) && (
                    <Grid item xs={12} md={6}>
                        <Paper sx={{ p: 2.5 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <TrendingUpIcon sx={{ color: PALETTE.navy, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Interim results</Typography>
                            </Box>
                            {Array.isArray(interimResults) ? (
                                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                    {interimResults.map((row, i) => (
                                        <Alert key={i} severity="info" sx={{ py: 0.25, '& .MuiAlert-message': { fontSize: '0.82rem' } }}>
                                            {typeof row === 'string' ? row : typeof row === 'object' ? Object.entries(row).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ') : String(row)}
                                        </Alert>
                                    ))}
                                </Box>
                            ) : typeof interimResults === 'object' ? (
                                <KeyValueRows obj={interimResults} emptyLabel="Empty interim payload." />
                            ) : (
                                <Typography variant="body2">{String(interimResults)}</Typography>
                            )}
                        </Paper>
                    </Grid>
                )}

                {visualizations.length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <AssessmentIcon sx={{ color: PALETTE.agent, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Visualizations</Typography>
                                <Chip label={visualizations.length} size="small" sx={{ ml: 'auto', bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />
                            </Box>
                            <Paper sx={{ p: 3, textAlign: 'center', bgcolor: PALETTE.bgAlt, border: `1px dashed ${PALETTE.border}` }}>
                                <Typography variant="body2" sx={{ color: PALETTE.slateMuted }}>
                                    Visualizations are generated from TLF data and will appear here when available
                                </Typography>
                            </Paper>
                        </Paper>
                    </Grid>
                )}

                {tlfs.length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <AnalyticsIcon sx={{ color: PALETTE.info, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>
                                    <ExplainableLabel term="TLF" variant="subtitle1" sx={{ fontWeight: 700 }}>
                                        Tables, Listings & Figures
                                    </ExplainableLabel>
                                </Typography>
                                <Chip label={tlfs.length} size="small" sx={{ ml: 'auto', bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 700 }} />
                            </Box>
                            <TableContainer sx={{ maxHeight: 320 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>ID</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Title</TableCell>
                                            <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.bgAlt }}>Status</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {tlfs.map((t, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: 600 }}>{t.table_id || t.id || `TLF-${i + 1}`}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{t.title || t.name}</TableCell>
                                                <TableCell>
                                                    <Chip
                                                        icon={t.status === 'generated' ? <CheckCircleIcon sx={{ fontSize: 12 }} /> : <HourglassEmptyIcon sx={{ fontSize: 12 }} />}
                                                        label={t.status || 'pending'}
                                                        size="small"
                                                        sx={{
                                                            height: 22,
                                                            fontSize: '0.65rem',
                                                            fontWeight: 700,
                                                            bgcolor: t.status === 'generated' ? PALETTE.successBg : t.status === 'failed' ? PALETTE.errorBg : PALETTE.warningBg,
                                                            color: t.status === 'generated' ? PALETTE.success : t.status === 'failed' ? PALETTE.error : PALETTE.warning,
                                                        }}
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </Paper>
                    </Grid>
                )}

                {csrSections.length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.agentBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <AssessmentIcon sx={{ color: PALETTE.agent, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>
                                    <ExplainableLabel term="CSR" variant="subtitle1" sx={{ fontWeight: 700 }}>CSR</ExplainableLabel>
                                    {' '}sections
                                </Typography>
                                <Chip label={csrSections.length} size="small" sx={{ ml: 'auto', bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />
                            </Box>
                            {csrTotalSections > 0 && (
                                <Box sx={{ mb: 2.5 }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                                        <Typography variant="caption" fontWeight={600}>CSR Readiness</Typography>
                                        <Typography variant="caption" fontWeight={700}>
                                            {csrReadySections}/{csrTotalSections} sections
                                        </Typography>
                                    </Box>
                                    <LinearProgress
                                        variant="determinate"
                                        value={Math.min(100, Math.max(0, (csrReadySections / csrTotalSections) * 100))}
                                        sx={{
                                            height: 8,
                                            borderRadius: 1,
                                            bgcolor: PALETTE.borderLight,
                                            '& .MuiLinearProgress-bar': { bgcolor: PALETTE.success, borderRadius: 1 },
                                        }}
                                    />
                                </Box>
                            )}
                            {csrSections.map((sec, i) => {
                                const title = typeof sec === 'string' ? sec : (sec.title || sec.section || sec.name || `Section ${i + 1}`);
                                const status = typeof sec === 'object' ? sec.status : null;
                                const ready = status === 'ready' || status === 'generated';
                                return (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.25, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                        {ready ? (
                                            <CheckCircleIcon sx={{ fontSize: 18, color: PALETTE.success }} />
                                        ) : (
                                            <HourglassEmptyIcon sx={{ fontSize: 18, color: PALETTE.warning }} />
                                        )}
                                        <Typography variant="body2" sx={{ flex: 1, fontSize: '0.88rem', color: PALETTE.navy }}>{title}</Typography>
                                        {status && (
                                            <Chip
                                                label={status}
                                                size="small"
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.6rem',
                                                    fontWeight: 700,
                                                    bgcolor: ready ? PALETTE.successBg : PALETTE.warningBg,
                                                    color: ready ? PALETTE.success : PALETTE.warning,
                                                }}
                                            />
                                        )}
                                    </Box>
                                );
                            })}
                        </Paper>
                    </Grid>
                )}

                {statCards.length === 0 && tlfs.length === 0 && csrSections.length === 0 && Object.keys(summaryStatistics).length === 0 && Object.keys(kpis).length === 0 && (
                    <Grid item xs={12}>
                        <Alert severity="info" sx={{ '& .MuiAlert-message': { width: '100%' } }}>
                            Analytics completed; detailed metrics will appear here when the agent returns structured KPIs and{' '}
                            <ExplainableLabel term="TLF">TLFs</ExplainableLabel>.
                        </Alert>
                    </Grid>
                )}
            </Grid>
        </Box>
    );
}
