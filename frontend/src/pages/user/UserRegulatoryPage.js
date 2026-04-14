import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress,
} from '@mui/material';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import GavelIcon from '@mui/icons-material/Gavel';
import VerifiedIcon from '@mui/icons-material/Verified';
import DescriptionIcon from '@mui/icons-material/Description';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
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

function wrapRegulationTerms(text, keyPrefix = 'reg') {
    if (typeof text !== 'string') return [text];
    const pattern = /(21 CFR Part 11|21 CFR 312(?:\.\d+)?|21 CFR 50(?:\.\d+)?|ICH[- ]GCP)/gi;
    const out = [];
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
        if (match.index > lastIndex) {
            out.push(
                <Typography component="span" variant="caption" key={`${keyPrefix}-plain-${lastIndex}`} sx={{ fontWeight: 600, fontSize: '0.7rem' }}>
                    {text.slice(lastIndex, match.index)}
                </Typography>
            );
        }
        const g = match[0];
        let term = g;
        if (/^21 CFR Part 11$/i.test(g)) term = '21 CFR Part 11';
        else if (/^21 CFR 312/i.test(g)) term = '21 CFR 312';
        else if (/^21 CFR 50/i.test(g)) term = '21 CFR 50';
        else if (/^ICH[- ]GCP$/i.test(g)) term = 'ICH-GCP';
        out.push(
            <ExplainableLabel key={`${keyPrefix}-ex-${match.index}`} term={term} variant="caption" sx={{ fontWeight: 600, fontSize: '0.7rem' }}>
                {g}
            </ExplainableLabel>
        );
        lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) {
        out.push(
            <Typography component="span" variant="caption" key={`${keyPrefix}-end`} sx={{ fontWeight: 600, fontSize: '0.7rem' }}>
                {text.slice(lastIndex)}
            </Typography>
        );
    }
    return out.length ? out : [text];
}

function StatCard({ title, value, subtitle, icon, color, bgColor }) {
    return (
        <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${bgColor || PALETTE.borderLight}`, position: 'relative', overflow: 'hidden' }}>
            <Box sx={{ position: 'absolute', top: -8, right: -8, opacity: 0.08, transform: 'rotate(15deg)' }}>
                {React.cloneElement(icon, { sx: { fontSize: 80, color } })}
            </Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.65rem', letterSpacing: 1 }}>{title}</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, color, my: 0.5, fontSize: '1.75rem', wordBreak: 'break-word' }}>{value}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>
        </Paper>
    );
}

function normalizeList(value) {
    if (Array.isArray(value)) return value;
    if (value == null) return [];
    if (typeof value === 'object') return Object.entries(value).map(([k, v]) => (typeof v === 'string' ? `${k}: ${v}` : { id: k, ...v }));
    return [String(value)];
}

export default function UserRegulatoryPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'regulatory_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('regulatory_agent');
    const isRunning = runningAgents.includes('regulatory_agent');
    const isFlaggedReanalyzing = feedbackSent.regulatory_agent === 'flagged' && !isComplete;
    const raw = getAgentOutput('regulatory_agent');
    const data = raw?.result || raw || {};

    const pkg = data.submission_package || {};
    const complianceStatus = data.compliance_status ?? data.compliance ?? '—';

    // Map submission_package fields to the UI schema
    const submissions = Array.isArray(data.submissions) && data.submissions.length > 0
        ? data.submissions
        : (pkg.sections_prepared || []).map((s, i) => ({ title: s, status: 'prepared', type: pkg.type || 'IND' }));

    const regulationsChecked = data.regulations_checked || pkg.regulatory_references || [];
    const regulationsList = Array.isArray(regulationsChecked)
        ? regulationsChecked
        : regulationsChecked && typeof regulationsChecked === 'object'
            ? Object.entries(regulationsChecked).map(([k, v]) => `${k}: ${v}`)
            : [];

    const violations = normalizeList(
        (Array.isArray(data.violations) && data.violations.length > 0)
            ? data.violations
            : (pkg.missing_items || []).map(item => `Missing: ${item}`)
    );
    const recommendations = normalizeList(data.recommendations);
    const auditFindings = normalizeList(data.audit_findings);
    const checklist = pkg.checklist || [];

    const violationCount = violations.length;
    const statusStr = String(complianceStatus).toLowerCase();
    const complianceOk = statusStr === 'ready' || (statusStr.includes('compliant') && !statusStr.includes('non'));
    const complianceColor = complianceOk ? PALETTE.success : (violationCount > 0 || statusStr.includes('fail') || statusStr.includes('non') || statusStr === 'incomplete') ? PALETTE.error : PALETTE.teal;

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Regulatory Compliance Check...</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>Reviewing submissions, applicable regulations, and audit readiness...</Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}><strong>Regulatory — Approved</strong>. Advancing...</Alert>
            )}
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="regulatory_agent" agentOutput={data}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.regulatory_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.regulatory_agent} />
            <AgentReviewBar
                agentName="regulatory_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.regulatory_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.regulatory_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.regulatory_agent}
                rerunCount={pipelineState?.rerun_counts?.regulatory_agent || 0}
            />
            <AgentAuditBanner
                agentName="regulatory_agent"
                rerunCount={pipelineState?.rerun_counts?.regulatory_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />
            <AgentExplainer>
                This page summarizes your regulatory submission package, compliance status, and any violations or audit findings. Missing items must be resolved before submission. Contact your regulatory affairs team for guidance.
            </AgentExplainer>
            <AgentReasoningCard
                agentName="regulatory_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />
            {!complianceOk && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    <strong>Action Required:</strong> Your regulatory submission is not yet complete. Review the checklist below and address all outstanding items before submission.
                </Alert>
            )}

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <GavelIcon sx={{ fontSize: 28, color: PALETTE.teal }} />
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>Regulatory Compliance</Typography>
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                Submissions, regulations reviewed, violations, and audit findings from the regulatory agent
            </Typography>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} sm={4}>
                    <StatCard title="Compliance status" value={typeof complianceStatus === 'string' ? complianceStatus : typeof complianceStatus === 'object' ? Object.entries(complianceStatus).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ') : String(complianceStatus)}
                        subtitle={complianceOk ? 'Meets reviewed requirements' : 'Review details below'}
                        icon={<VerifiedIcon />} color={complianceColor}
                        bgColor={complianceOk ? PALETTE.successBg : violationCount > 0 ? PALETTE.errorBg : PALETTE.tealBg} />
                </Grid>
                <Grid item xs={12} sm={4}>
                    <StatCard title="Submissions" value={submissions.length}
                        subtitle={submissions.length === 1 ? '1 regulatory submission' : `${submissions.length} regulatory submissions`}
                        icon={<DescriptionIcon />} color={PALETTE.teal} bgColor={PALETTE.tealBg} />
                </Grid>
                <Grid item xs={12} sm={4}>
                    <StatCard title="Violations" value={violationCount}
                        subtitle={violationCount === 0 ? 'No violations flagged' : 'Items require attention'}
                        icon={<GavelIcon />} color={violationCount > 0 ? PALETTE.error : PALETTE.success}
                        bgColor={violationCount > 0 ? PALETTE.errorBg : PALETTE.successBg} />
                </Grid>
            </Grid>

            <Grid container spacing={2.5}>
                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2 }}>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: PALETTE.navy, mb: 2 }}>
                            <DescriptionIcon sx={{ fontSize: 18, color: PALETTE.teal }} /> Submission Package
                            {pkg.type && <Chip label={pkg.type} size="small" sx={{ ml: 1, fontWeight: 600, fontSize: '0.65rem', bgcolor: PALETTE.infoBg, color: PALETTE.info }} />}
                            {pkg.completeness && <Chip label={pkg.completeness} size="small" sx={{ ml: 0.5, fontWeight: 600, fontSize: '0.65rem', bgcolor: PALETTE.tealBg, color: PALETTE.teal }} />}
                        </Typography>
                        {submissions.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">No submission records in this output.</Typography>
                        ) : (
                            submissions.map((sub, i) => (
                                <Box key={i} sx={{ p: 1.5, mb: 1, borderRadius: 1.5, bgcolor: PALETTE.bgAlt, borderLeft: `4px solid ${PALETTE.teal}` }}>
                                    <Typography variant="body2" fontWeight={700}>
                                        {sub.title || sub.name || sub.type || `Submission ${i + 1}`}
                                    </Typography>
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
                                        {sub.status && <Chip label={sub.status} size="small" sx={{ fontWeight: 600, fontSize: '0.65rem', bgcolor: PALETTE.infoBg, color: PALETTE.info }} />}
                                        {sub.jurisdiction && <Chip label={sub.jurisdiction} size="small" sx={{ fontWeight: 600, fontSize: '0.65rem' }} />}
                                        {sub.due_date && <Chip label={sub.due_date} size="small" variant="outlined" sx={{ fontSize: '0.65rem' }} />}
                                    </Box>
                                    {sub.summary && <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>{sub.summary}</Typography>}
                                    {sub.description && !sub.summary && <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>{sub.description}</Typography>}
                                </Box>
                            ))
                        )}
                    </Paper>

                    {checklist.length > 0 && (
                        <Paper sx={{ p: 2.5, borderRadius: 2, mt: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mb: 2 }}>
                                Submission Checklist ({checklist.filter(c => c.status === 'complete').length}/{checklist.filter(c => c.status !== 'na').length} complete)
                            </Typography>
                            {checklist.map((item, i) => {
                                const isComplete = item.status === 'complete';
                                return (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.75, borderBottom: i < checklist.length - 1 ? `1px solid ${PALETTE.borderLight}` : 'none' }}>
                                        {isComplete ? (
                                            <CheckBoxIcon sx={{ color: PALETTE.success, fontSize: 22, flexShrink: 0, mt: '1px' }} />
                                        ) : (
                                            <CheckBoxOutlineBlankIcon sx={{ color: PALETTE.slateMuted, fontSize: 22, flexShrink: 0, mt: '1px' }} />
                                        )}
                                        <Typography variant="body2" sx={{ flex: 1, color: PALETTE.navy, fontSize: '0.8rem' }}>{item.item}</Typography>
                                    </Box>
                                );
                            })}
                        </Paper>
                    )}
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, borderRadius: 2 }}>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: PALETTE.navy, mb: 2 }}>
                            <VerifiedIcon sx={{ fontSize: 18, color: PALETTE.success }} /> Audit findings
                        </Typography>
                        {auditFindings.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">No audit findings listed.</Typography>
                        ) : (
                            auditFindings.map((finding, i) => (
                                <Alert key={i} severity="info" sx={{ mb: 1, py: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                    {typeof finding === 'string' ? finding : (finding.text || finding.finding || finding.description || JSON.stringify(finding))}
                                </Alert>
                            ))
                        )}
                    </Paper>

                    {regulationsList.length > 0 && (
                        <Paper sx={{ p: 2.5, borderRadius: 2, mt: 2 }}>
                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.teal, letterSpacing: 0.5 }}>REGULATIONS CHECKED</Typography>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
                                {regulationsList.map((reg, i) => {
                                    const label = typeof reg === 'string' ? reg : (reg.code || reg.name || reg.id || String(reg));
                                    return (
                                        <Chip
                                            key={i}
                                            label={(
                                                <Box component="span" sx={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.25 }}>
                                                    {wrapRegulationTerms(String(label), `r-${i}`)}
                                                </Box>
                                            )}
                                            size="small"
                                            sx={{ bgcolor: PALETTE.bgAlt, color: PALETTE.slate, fontWeight: 600, fontSize: '0.7rem' }}
                                        />
                                    );
                                })}
                            </Box>
                        </Paper>
                    )}
                </Grid>

                {(violations.length > 0 || recommendations.length > 0) && (
                    <Grid item xs={12}>
                        {violations.length > 0 && (
                            <Paper sx={{ p: 2.5, borderRadius: 2, mb: 2, border: `1px solid ${PALETTE.errorBorder}` }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: PALETTE.error, mb: 1.5 }}>
                                    <GavelIcon sx={{ fontSize: 18 }} /> Violations
                                </Typography>
                                {violations.map((v, i) => {
                                    if (typeof v === 'string') {
                                        return (
                                            <Alert key={i} severity="error" sx={{ mb: 1, py: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                                {v}
                                            </Alert>
                                        );
                                    }
                                    const sev = String(v.severity || '').toLowerCase();
                                    const sevColor = sev === 'critical' ? PALETTE.error : sev === 'major' ? PALETTE.warning : sev === 'minor' ? PALETTE.teal : PALETTE.slateMuted;
                                    const sevBg = sev === 'critical' ? PALETTE.errorBg : sev === 'major' ? PALETTE.warningBg : sev === 'minor' ? PALETTE.tealBg : PALETTE.bgAlt;
                                    const rec = v.recommended_actions;
                                    const recText = (() => {
                                        if (rec == null || rec === '') return '';
                                        if (Array.isArray(rec)) {
                                            return rec.filter(Boolean).map((x) => (typeof x === 'string' ? x : (x?.text || x?.action || ''))).filter(Boolean).join('; ');
                                        }
                                        if (typeof rec === 'string') return rec;
                                        if (typeof rec === 'object') return rec.text || rec.summary || '';
                                        return String(rec);
                                    })();
                                    const body = (v.rule || v.code ? `${v.rule || v.code}: ` : '') + (v.description || v.detail || v.message || JSON.stringify(v));
                                    return (
                                        <Alert key={i} severity="error" sx={{ mb: 1, py: 1, '& .MuiAlert-message': { width: '100%', fontSize: '0.8rem' } }}>
                                            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: recText ? 0.75 : 0 }}>
                                                {sev ? (
                                                    <Chip label={v.severity} size="small" sx={{ fontWeight: 700, fontSize: '0.65rem', textTransform: 'capitalize', bgcolor: sevBg, color: sevColor }} />
                                                ) : null}
                                                <Typography component="span" variant="body2" sx={{ flex: 1, minWidth: 0, fontSize: '0.8rem' }}>{body}</Typography>
                                            </Box>
                                            {recText ? (
                                                <Typography variant="body2" sx={{ mt: 0.5, fontSize: '0.75rem', color: PALETTE.navyLight }}>
                                                    <strong>What to do:</strong> {recText}
                                                </Typography>
                                            ) : null}
                                        </Alert>
                                    );
                                })}
                            </Paper>
                        )}
                        {recommendations.length > 0 && (
                            <Paper sx={{ p: 2.5, borderRadius: 2, bgcolor: PALETTE.infoBg, border: `1px solid ${PALETTE.infoBorder}` }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1.5 }}>Recommendations</Typography>
                                {recommendations.map((rec, i) => (
                                    <Typography key={i} variant="body2" sx={{ mb: 1, color: PALETTE.slate }}>
                                        {typeof rec === 'string' ? rec : (rec.text || rec.recommendation || JSON.stringify(rec))}
                                    </Typography>
                                ))}
                            </Paper>
                        )}
                    </Grid>
                )}
            </Grid>
        </Box>
    );
}
