import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress, LinearProgress, Collapse, IconButton,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import DatasetIcon from '@mui/icons-material/Dataset';
import BugReportIcon from '@mui/icons-material/BugReport';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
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

function pctNumber(v) {
    if (v == null || Number.isNaN(v)) return null;
    const n = typeof v === 'number' ? v : parseFloat(v);
    if (Number.isNaN(n)) return null;
    return n <= 1 ? n * 100 : n;
}

function formatIssue(issue, index) {
    if (issue == null) return `Issue ${index + 1}`;
    if (typeof issue === 'string') return issue;
    const parts = [
        issue.message,
        issue.description,
        issue.suggested_fix,
        issue.field && issue.issue_type ? `${issue.field}: ${issue.issue_type}` : null,
        issue.entry_id && issue.field ? `${issue.entry_id} · ${issue.field}` : null,
    ].filter(Boolean);
    if (parts.length) return parts[0];
    try {
        return JSON.stringify(issue);
    } catch {
        return `Issue ${index + 1}`;
    }
}

function issueSeverity(issue) {
    if (!issue || typeof issue === 'string') return null;
    const s = issue.severity || issue.level || null;
    return s == null ? null : String(s).toLowerCase();
}

function qualityScoreInterpretation(pct) {
    if (pct == null || Number.isNaN(pct)) return null;
    if (pct >= 90) return 'Excellent — data quality meets standards';
    if (pct >= 70) return 'Good — minor issues to address';
    if (pct >= 40) return 'Fair — review and correct identified issues';
    return 'Poor — significant data issues require attention';
}

function IssueDetailRow({ label, value }) {
    if (value === undefined || value === null || value === '') return null;
    const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
    return (
        <Box sx={{ mt: 1 }}>
            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navyMuted, display: 'block', mb: 0.25 }}>
                {label}
            </Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                {text}
            </Typography>
        </Box>
    );
}

function firstDefined(obj, keys) {
    if (!obj || typeof obj !== 'object') return null;
    for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = obj[k];
        if (v !== undefined && v !== null && v !== '') return v;
    }
    return null;
}

function coerceBoolish(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const l = v.toLowerCase();
        if (l === 'true' || l === 'yes') return true;
        if (l === 'false' || l === 'no') return false;
    }
    return v;
}

function issueAutoResolvable(issue) {
    if (!issue || typeof issue === 'string') return null;
    const v = firstDefined(issue, ['auto_resolvable', 'auto_resolve', 'resolvable']);
    if (v === undefined || v === null) return null;
    return coerceBoolish(v);
}

function issueAutoResolved(issue) {
    if (!issue || typeof issue === 'string' || issue.auto_resolved === undefined) return null;
    return coerceBoolish(issue.auto_resolved);
}

export default function UserDataQualityPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const [recordsReviewedOpen, setRecordsReviewedOpen] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'data_quality_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('data_quality_agent');
    const isRunning = runningAgents.includes('data_quality_agent');
    const data = getAgentOutput('data_quality_agent') || {};
    const summary = data.summary || {};
    const issues = data.issues?.length
        ? data.issues
        : (data.queries || data.findings || []);
    const validationRules = data.validation_rules || [];
    const anomalies = data.anomalies || [];
    const recordsReviewed = data.data_entries || data.records_reviewed || data.reviewed_records || [];

    const totalRecords = data.total_records ?? summary.total_reviewed ?? (data.data_entries?.length ?? 0);
    const issuesCount = issues.length || summary.issues_found || 0;

    let qualityScorePct = pctNumber(data.quality_score);
    if (qualityScorePct == null && totalRecords >= 0) {
        if (issuesCount === 0 && (totalRecords > 0 || data.status !== 'awaiting_data')) {
            qualityScorePct = 100;
        } else if (totalRecords > 0) {
            qualityScorePct = Math.max(0, Math.min(100, 100 - (issuesCount / Math.max(totalRecords, 1)) * 100));
        }
    }

    let compliancePct = pctNumber(data.compliance_rate);
    if (compliancePct == null && totalRecords > 0) {
        compliancePct = Math.max(0, Math.min(100, ((totalRecords - issuesCount) / totalRecords) * 100));
    }

    const qualityBarColor = qualityScorePct == null
        ? PALETTE.slate
        : qualityScorePct >= 85
            ? PALETTE.success
            : qualityScorePct >= 60
                ? PALETTE.warning
                : PALETTE.error;

    const isFlaggedReanalyzing = feedbackSent.data_quality_agent === 'flagged' && !isComplete;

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
                    <LinearProgress sx={{ mt: 3, maxWidth: 280, mx: 'auto', borderRadius: 2, '& .MuiLinearProgress-bar': { bgcolor: PALETTE.warning } }} />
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
                    Running Data Quality Analysis...
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    Validating eCRF records, rules, and anomaly detection...
                </Typography>
                {loading && (
                    <LinearProgress sx={{ mt: 3, maxWidth: 280, mx: 'auto', borderRadius: 2, '& .MuiLinearProgress-bar': { bgcolor: PALETTE.teal } }} />
                )}
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}>
                    <strong>Data Quality — Approved</strong>. Advancing...
                </Alert>
            )}
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="data_quality_agent"
                agentOutput={data}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.data_quality_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.data_quality_agent}
            />
            <AgentReviewBar
                agentName="data_quality_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.data_quality_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.data_quality_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.data_quality_agent}
                rerunCount={pipelineState?.rerun_counts?.data_quality_agent || 0}
            />
            <AgentAuditBanner
                agentName="data_quality_agent"
                rerunCount={pipelineState?.rerun_counts?.data_quality_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />
            <AgentExplainer>
                The data quality agent scans all trial data for anomalies, missing values, protocol deviations, and inconsistencies. Each issue includes a suggested fix. Critical and major issues should be resolved before the next analysis cycle.
            </AgentExplainer>
            <AgentReasoningCard
                agentName="data_quality_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <FactCheckIcon sx={{ color: PALETTE.teal, fontSize: 28 }} />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>
                    Data Quality
                </Typography>
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 2 }}>
                Quality score, compliance, validation findings, and anomalies from the data quality agent
            </Typography>

            <Paper
                variant="outlined"
                sx={{
                    p: 2,
                    mb: 3,
                    borderColor: PALETTE.border,
                    bgcolor: PALETTE.cardBg,
                }}
            >
                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navy, display: 'block', mb: 1.25, letterSpacing: 0.4 }}>
                    Issue severity
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: PALETTE.error, mt: 0.5, flexShrink: 0 }} />
                        <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.55 }}>
                            <Typography component="span" fontWeight={700} sx={{ color: PALETTE.error }}>Critical</Typography>
                            {' — '}
                            Requires immediate resolution — blocks trial progression
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: PALETTE.warning, mt: 0.5, flexShrink: 0 }} />
                        <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.55 }}>
                            <Typography component="span" fontWeight={700} sx={{ color: PALETTE.warning }}>Major</Typography>
                            {' — '}
                            Must be addressed before the next analysis cycle
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: PALETTE.info, mt: 0.5, flexShrink: 0 }} />
                        <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.55 }}>
                            <Typography component="span" fontWeight={700} sx={{ color: PALETTE.info }}>Minor</Typography>
                            {' — '}
                            Should be corrected but does not block progress
                        </Typography>
                    </Box>
                </Box>
            </Paper>

            {data.status === 'awaiting_data' ? (
                <>
                    <Alert severity="info" sx={{ mb: 3 }}>
                        <Typography variant="body2" fontWeight={600}>
                            {data.message || 'Awaiting patient data to begin quality review'}
                        </Typography>
                        {data.expected_trigger && (
                            <Typography variant="caption" sx={{ display: 'block', mt: 0.5, opacity: 0.8 }}>
                                Trigger: {data.expected_trigger}
                            </Typography>
                        )}
                    </Alert>

                    {(data.required_data || []).length > 0 && (
                        <Paper sx={{ p: 2.5, mb: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                <DatasetIcon sx={{ color: PALETTE.info, fontSize: 22 }} />
                                <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                    Required Data Sources
                                </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                {data.required_data.map((item, i) => (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1, borderLeft: `3px solid ${PALETTE.infoBorder}` }}>
                                        <HourglassEmptyIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                        <Typography variant="body2" sx={{ color: PALETTE.slate }}>{item}</Typography>
                                    </Box>
                                ))}
                            </Box>
                        </Paper>
                    )}

                    <Paper sx={{ p: 2.5, bgcolor: PALETTE.bgAlt }}>
                        <Typography variant="body2" sx={{ color: PALETTE.slate }}>
                            Quality checks, compliance scoring, and anomaly detection will begin automatically once patient enrollment data flows into the system.
                        </Typography>
                    </Paper>
                </>
            ) : (
                <>
                    <Grid container spacing={2} sx={{ mb: 3 }}>
                        <Grid item xs={6} md={3}>
                            <Paper
                                sx={{
                                    p: 2,
                                    textAlign: 'center',
                                    border: `1px solid ${PALETTE.tealBorder}`,
                                    bgcolor: PALETTE.tealBg,
                                }}
                            >
                                <FactCheckIcon sx={{ fontSize: 22, color: PALETTE.teal, mb: 0.5 }} />
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    <ExplainableLabel term="GCP" variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                                        Quality score
                                    </ExplainableLabel>
                                </Typography>
                                <Typography variant="h4" fontWeight={800} sx={{ color: PALETTE.navy, my: 0.5 }}>
                                    {qualityScorePct != null ? `${qualityScorePct.toFixed(0)}%` : '—'}
                                </Typography>
                                <LinearProgress
                                    variant="determinate"
                                    value={qualityScorePct != null ? Math.min(100, qualityScorePct) : 0}
                                    sx={{
                                        height: 6,
                                        borderRadius: 3,
                                        bgcolor: 'rgba(0,0,0,0.06)',
                                        '& .MuiLinearProgress-bar': { borderRadius: 3, bgcolor: qualityBarColor },
                                    }}
                                />
                                {qualityScoreInterpretation(qualityScorePct) && (
                                    <Typography
                                        variant="caption"
                                        sx={{ display: 'block', mt: 1.25, color: PALETTE.slate, lineHeight: 1.5, textAlign: 'left' }}
                                    >
                                        {qualityScoreInterpretation(qualityScorePct)}
                                    </Typography>
                                )}
                            </Paper>
                        </Grid>
                        <Grid item xs={6} md={3}>
                            <Paper sx={{ p: 2, textAlign: 'center', border: `1px solid ${PALETTE.borderLight}` }}>
                                <DatasetIcon sx={{ fontSize: 22, color: PALETTE.navyMuted, mb: 0.5 }} />
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    Total records
                                </Typography>
                                <Typography variant="h4" fontWeight={800} sx={{ color: PALETTE.navy, mt: 0.5 }}>
                                    {totalRecords.toLocaleString()}
                                </Typography>
                            </Paper>
                        </Grid>
                        <Grid item xs={6} md={3}>
                            <Paper sx={{ p: 2, textAlign: 'center', border: `1px solid ${PALETTE.borderLight}` }}>
                                <FactCheckIcon sx={{ fontSize: 22, color: PALETTE.success, mb: 0.5 }} />
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    Compliance rate
                                </Typography>
                                <Typography variant="h4" fontWeight={800} sx={{ color: PALETTE.success, mt: 0.5 }}>
                                    {compliancePct == null ? '—' : `${compliancePct.toFixed(1)}%`}
                                </Typography>
                            </Paper>
                        </Grid>
                        <Grid item xs={6} md={3}>
                            <Paper
                                sx={{
                                    p: 2,
                                    textAlign: 'center',
                                    border: `1px solid ${issuesCount > 0 ? PALETTE.errorBorder : PALETTE.borderLight}`,
                                    bgcolor: issuesCount > 0 ? PALETTE.errorBg : PALETTE.cardBg,
                                }}
                            >
                                <BugReportIcon sx={{ fontSize: 22, color: issuesCount > 0 ? PALETTE.error : PALETTE.slate, mb: 0.5 }} />
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    Issues
                                </Typography>
                                <Typography
                                    variant="h4"
                                    fontWeight={800}
                                    sx={{ color: issuesCount > 0 ? PALETTE.error : PALETTE.navy, mt: 0.5 }}
                                >
                                    {issuesCount}
                                </Typography>
                            </Paper>
                        </Grid>
                    </Grid>

                    <Paper sx={{ p: 2.5, mb: 2 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <BugReportIcon sx={{ color: PALETTE.error, fontSize: 22 }} />
                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                Issues & queries
                            </Typography>
                            {issuesCount > 0 && (
                                <Chip
                                    label={issuesCount}
                                    size="small"
                                    sx={{ ml: 'auto', bgcolor: PALETTE.errorBg, color: PALETTE.error, fontWeight: 700 }}
                                />
                            )}
                        </Box>
                        {issues.length === 0 ? (
                            <Typography variant="body2" sx={{ color: PALETTE.slate }}>
                                No data quality issues reported for this run.
                            </Typography>
                        ) : (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                {issues.map((issue, i) => {
                                    if (typeof issue === 'string') {
                                        return (
                                            <Paper
                                                key={i}
                                                variant="outlined"
                                                sx={{
                                                    p: 2,
                                                    borderColor: PALETTE.border,
                                                    borderLeftWidth: 4,
                                                    borderLeftColor: PALETTE.slateMuted,
                                                }}
                                            >
                                                <Typography variant="body2" sx={{ lineHeight: 1.55, color: PALETTE.slate }}>
                                                    {issue}
                                                </Typography>
                                            </Paper>
                                        );
                                    }
                                    const sev = issueSeverity(issue);
                                    const borderLeftColor = sev === 'critical'
                                        ? PALETTE.error
                                        : sev === 'major'
                                            ? PALETTE.warning
                                            : sev === 'minor'
                                                ? PALETTE.info
                                                : PALETTE.teal;
                                    const chipBg = sev === 'critical'
                                        ? PALETTE.errorBg
                                        : sev === 'major'
                                            ? PALETTE.warningBg
                                            : sev === 'minor'
                                                ? PALETTE.infoBg
                                                : PALETTE.tealBg;
                                    const chipColor = sev === 'critical'
                                        ? PALETTE.error
                                        : sev === 'major'
                                            ? PALETTE.warning
                                            : sev === 'minor'
                                                ? PALETTE.info
                                                : PALETTE.teal;
                                    const summaryLine = firstDefined(issue, ['message', 'description', 'issue', 'title'])
                                        || formatIssue(issue, i);
                                    const fieldName = firstDefined(issue, ['field', 'form', 'data_field', 'variable']);
                                    const currentVal = firstDefined(issue, ['current_value', 'value', 'observed_value', 'observed']);
                                    const expectedVal = firstDefined(issue, ['expected_range', 'expected_value', 'expected', 'reference_range', 'acceptable_range']);
                                    const suggestedFix = firstDefined(issue, ['suggested_fix', 'resolution', 'recommended_action']);
                                    const autoRes = issueAutoResolvable(issue);
                                    const autoResolved = issueAutoResolved(issue);
                                    return (
                                        <Paper
                                            key={i}
                                            variant="outlined"
                                            sx={{
                                                p: 2,
                                                borderColor: PALETTE.border,
                                                borderLeftWidth: 4,
                                                borderLeftColor,
                                            }}
                                        >
                                            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                                                {sev && (
                                                    <Chip
                                                        label={String(sev)}
                                                        size="small"
                                                        sx={{
                                                            height: 22,
                                                            fontSize: '0.65rem',
                                                            fontWeight: 700,
                                                            textTransform: 'capitalize',
                                                            bgcolor: chipBg,
                                                            color: chipColor,
                                                        }}
                                                    />
                                                )}
                                                <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1, color: PALETTE.navy, lineHeight: 1.45 }}>
                                                    {summaryLine}
                                                </Typography>
                                            </Box>
                                            <IssueDetailRow label="Field" value={fieldName} />
                                            <IssueDetailRow label="Current value" value={currentVal} />
                                            <IssueDetailRow label="Expected range / value" value={expectedVal} />
                                            <IssueDetailRow label="Suggested fix" value={suggestedFix} />
                                            <IssueDetailRow label="Issue type" value={firstDefined(issue, ['issue_type', 'category', 'type'])} />
                                            <IssueDetailRow label="Entry / record" value={firstDefined(issue, ['entry_id', 'record_id', 'query_id'])} />
                                            <IssueDetailRow label="Patient" value={firstDefined(issue, ['patient_id', 'subject_id'])} />
                                            {autoRes !== null && autoRes !== undefined && (
                                                <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navyMuted }}>
                                                        Auto-resolvable
                                                    </Typography>
                                                    <Chip
                                                        label={typeof autoRes === 'boolean' ? (autoRes ? 'Yes' : 'No') : String(autoRes)}
                                                        size="small"
                                                        sx={{
                                                            height: 22,
                                                            fontSize: '0.65rem',
                                                            fontWeight: 700,
                                                            bgcolor: autoRes === true ? PALETTE.successBg : PALETTE.bgAlt,
                                                            color: autoRes === true ? PALETTE.success : PALETTE.slate,
                                                        }}
                                                    />
                                                </Box>
                                            )}
                                            {autoResolved !== null && autoResolved !== undefined && (
                                                <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navyMuted }}>
                                                        Automatically resolved
                                                    </Typography>
                                                    <Chip
                                                        label={typeof autoResolved === 'boolean' ? (autoResolved ? 'Yes' : 'No') : String(autoResolved)}
                                                        size="small"
                                                        sx={{
                                                            height: 22,
                                                            fontSize: '0.65rem',
                                                            fontWeight: 700,
                                                            bgcolor: autoResolved === true ? PALETTE.successBg : PALETTE.bgAlt,
                                                            color: autoResolved === true ? PALETTE.success : PALETTE.slate,
                                                        }}
                                                    />
                                                </Box>
                                            )}
                                        </Paper>
                                    );
                                })}
                            </Box>
                        )}
                    </Paper>

                    {(validationRules.length > 0 || anomalies.length > 0) && (
                        <Grid container spacing={2}>
                            {validationRules.length > 0 && (
                                <Grid item xs={12} md={6}>
                                    <Paper sx={{ p: 2.5, height: '100%' }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                            <FactCheckIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                                Validation rules
                                            </Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                            {validationRules.map((rule, i) => (
                                                <Typography
                                                    key={i}
                                                    variant="body2"
                                                    sx={{ pl: 1, borderLeft: `3px solid ${PALETTE.tealBorder}`, color: PALETTE.slate }}
                                                >
                                                    {typeof rule === 'string' ? rule : rule.name || rule.rule || JSON.stringify(rule)}
                                                </Typography>
                                            ))}
                                        </Box>
                                    </Paper>
                                </Grid>
                            )}
                            {anomalies.length > 0 && (
                                <Grid item xs={12} md={validationRules.length > 0 ? 6 : 12}>
                                    <Paper
                                        sx={{
                                            p: 2.5,
                                            height: '100%',
                                            border: `1px solid ${PALETTE.warningBorder}`,
                                            bgcolor: PALETTE.warningBg,
                                        }}
                                    >
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                            <DatasetIcon sx={{ color: PALETTE.warning, fontSize: 22 }} />
                                            <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                                Anomalies
                                            </Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                            {anomalies.map((a, i) => (
                                                <Chip
                                                    key={i}
                                                    label={typeof a === 'string' ? a : a.label || a.type || JSON.stringify(a)}
                                                    sx={{ bgcolor: PALETTE.cardBg, color: PALETTE.warning, fontWeight: 600 }}
                                                />
                                            ))}
                                        </Box>
                                    </Paper>
                                </Grid>
                            )}
                        </Grid>
                    )}
                </>
            )}

            {recordsReviewed.length > 0 && (
                <Paper sx={{ mt: 3, overflow: 'hidden', border: `1px solid ${PALETTE.borderLight}` }}>
                    <Box
                        onClick={() => setRecordsReviewedOpen((o) => !o)}
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            p: 2,
                            cursor: 'pointer',
                            '&:hover': { bgcolor: PALETTE.bgAlt },
                        }}
                    >
                        <DatasetIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                        <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1, color: PALETTE.navy }}>
                            Records Reviewed
                        </Typography>
                        <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                            {recordsReviewed.length} {recordsReviewed.length === 1 ? 'entry' : 'entries'}
                        </Typography>
                        <IconButton size="small" aria-expanded={recordsReviewedOpen} aria-label="Toggle records reviewed">
                            <ExpandMoreIcon
                                sx={{
                                    color: PALETTE.slateMuted,
                                    transform: recordsReviewedOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                    transition: 'transform 0.2s',
                                }}
                            />
                        </IconButton>
                    </Box>
                    <Collapse in={recordsReviewedOpen}>
                        <Box sx={{ px: 2, pb: 2, pt: 0, borderTop: `1px solid ${PALETTE.border}` }}>
                            {recordsReviewed.map((entry, idx) => (
                                <Paper
                                    key={idx}
                                    variant="outlined"
                                    sx={{
                                        p: 1.5,
                                        mb: 1,
                                        borderColor: PALETTE.borderLight,
                                        '&:last-of-type': { mb: 0 },
                                    }}
                                >
                                    {typeof entry === 'string' ? (
                                        <Typography variant="body2" sx={{ color: PALETTE.slate, whiteSpace: 'pre-wrap' }}>
                                            {entry}
                                        </Typography>
                                    ) : (
                                        <Typography
                                            variant="body2"
                                            component="pre"
                                            sx={{
                                                whiteSpace: 'pre-wrap',
                                                fontFamily: 'ui-monospace, monospace',
                                                fontSize: '0.78rem',
                                                m: 0,
                                                color: PALETTE.navyLight,
                                            }}
                                        >
                                            {JSON.stringify(entry, null, 2)}
                                        </Typography>
                                    )}
                                </Paper>
                            ))}
                        </Box>
                    </Collapse>
                </Paper>
            )}
        </Box>
    );
}
