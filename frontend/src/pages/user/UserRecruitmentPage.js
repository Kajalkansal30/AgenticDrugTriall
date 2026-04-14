import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, CircularProgress, IconButton,
} from '@mui/material';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import GroupsIcon from '@mui/icons-material/Groups';
import CampaignIcon from '@mui/icons-material/Campaign';
import EmailIcon from '@mui/icons-material/Email';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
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

function normalizeRecruitmentOutput(raw) {
    const result = raw?.result?.result || raw?.result || raw || {};
    const patientSummary = result.patient_summary || {};
    const outreach = result.outreach_template || {};

    let strategies = Array.isArray(result.strategies) ? result.strategies : [];
    if (strategies.length === 0) {
        const built = [];
        if (patientSummary.title || patientSummary.what_is_study) {
            built.push({
                name: 'Patient-facing narrative',
                description: patientSummary.what_is_study || patientSummary.title,
                priority: 'primary',
            });
        }
        if (patientSummary.who_can_participate) {
            built.push({
                name: 'Eligibility messaging',
                description: patientSummary.who_can_participate,
                priority: 'high',
            });
        }
        if (patientSummary.risks_benefits) {
            built.push({
                name: 'Risks & benefits',
                description: patientSummary.risks_benefits,
                priority: 'standard',
            });
        }
        strategies = built.filter((s) => s.description);
    }

    let channels = Array.isArray(result.channels) ? result.channels : [];
    if (channels.length === 0) {
        if (outreach.email_subject || outreach.email_body) {
            channels.push({ type: 'email', label: 'Email', hint: outreach.email_subject || 'Outreach email' });
        }
        if (outreach.sms_message) {
            channels.push({ type: 'sms', label: 'SMS', hint: 'Short-form SMS' });
        }
    }

    const equity = result.equity_considerations || [];
    const diversity_metrics = result.diversity_metrics && typeof result.diversity_metrics === 'object'
        ? result.diversity_metrics
        : (equity.length > 0 ? { considerations: equity.length } : {});

    const projected_timeline = result.projected_timeline
        ?? (typeof patientSummary.what_to_expect === 'string' ? patientSummary.what_to_expect : null);

    const recruitment_targets = result.recruitment_targets && typeof result.recruitment_targets === 'object'
        ? result.recruitment_targets
        : {};

    return {
        result,
        patientSummary,
        outreach,
        strategies,
        channels,
        equity,
        diversity_metrics,
        projected_timeline,
        recruitment_targets,
    };
}

function humanizeMetricKey(key) {
    return String(key).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function diversityMetricExplanation(key, value) {
    const label = humanizeMetricKey(key).toLowerCase();
    const valStr = typeof value === 'object' && value !== null
        ? JSON.stringify(value)
        : String(value);

    if (label.includes('age') && label.includes('divers')) {
        return `Age diversity (${valStr}) indicates how broadly recruitment spans age groups so the enrolled cohort reflects the real-world population that may use the therapy, not only the easiest-to-reach ages.`;
    }
    if (label.includes('gender') || label.includes('sex')) {
        return `Gender balance (${valStr}) supports inclusive messaging and site selection so eligible participants are not unintentionally excluded by language, imagery, or channel bias.`;
    }
    if (label.includes('geograph') || label.includes('region') || label.includes('rural') || label.includes('urban')) {
        return `Geographic reach (${valStr}) highlights whether outreach is distributed across locations and community types, reducing over-concentration in a few convenient sites.`;
    }
    if (label.includes('race') || label.includes('ethnic') || label.includes('minority') || label.includes('underrepresented')) {
        return `Representation (${valStr}) tracks attention to historically under-enrolled groups so the trial can generate evidence relevant to diverse patient communities.`;
    }
    if (label.includes('socioeconomic') || label.includes('income') || label.includes('access')) {
        return `Socioeconomic access (${valStr}) reflects barriers such as transportation, time off work, or digital access that can skew who responds to recruitment unless proactively addressed.`;
    }
    if (label.includes('language') || label.includes('cultur')) {
        return `Language and cultural fit (${valStr}) means materials and staff capacity align with the languages and norms of the communities you intend to enroll.`;
    }
    if (label === 'considerations' && !Number.isNaN(Number(value))) {
        return `The agent recorded ${valStr} distinct equity-related consideration(s) in the output; review each note below for concrete recruitment actions.`;
    }
    return `This metric ("${humanizeMetricKey(key)}": ${valStr}) summarizes how the recruitment plan addresses equitable reach; pair it with the notes below when planning sites, media, and consent processes.`;
}

function equityConsiderationChipLabel(line, index) {
    if (typeof line === 'string') {
        const t = line.trim();
        if (!t) return `Equity consideration ${index + 1}`;
        const words = t.split(/\s+/).slice(0, 6).join(' ');
        return words.length < t.length ? `${words}…` : words;
    }
    if (line && typeof line === 'object') {
        const first = Object.entries(line)[0];
        if (first) return humanizeMetricKey(first[0]);
    }
    return `Equity consideration ${index + 1}`;
}

function equityConsiderationBody(line) {
    if (typeof line === 'string') return line;
    if (line && typeof line === 'object') {
        return Object.entries(line).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ');
    }
    return String(line);
}

export default function UserRecruitmentPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const [copied, setCopied] = useState('');
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { pipelineState, completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'recruitment_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    const isComplete = completedAgents.includes('recruitment_agent');
    const isRunning = runningAgents.includes('recruitment_agent');
    const isFlaggedReanalyzing = feedbackSent.recruitment_agent === 'flagged' && !isComplete;

    const data = getAgentOutput('recruitment_agent');
    const {
        result,
        patientSummary,
        outreach,
        strategies,
        channels,
        equity,
        diversity_metrics,
        projected_timeline,
        recruitment_targets,
    } = useMemo(() => normalizeRecruitmentOutput(data), [data]);

    const diversityMetricEntries = useMemo(() => {
        const dm = diversity_metrics;
        if (!dm || typeof dm !== 'object') return [];
        return Object.entries(dm).filter(([, v]) => v != null && v !== '');
    }, [diversity_metrics]);

    const targetLabel = useMemo(() => {
        const t = recruitment_targets;
        if (t == null || typeof t !== 'object') return '—';
        const n = t.total ?? t.target_enrollment ?? t.n ?? t.goal;
        if (n != null && n !== '') return String(n);
        const keys = Object.keys(t);
        if (keys.length === 0) return '—';
        return `${keys.length} target(s)`;
    }, [recruitment_targets]);

    const hasNumericEnrollmentTarget = useMemo(() => {
        const t = recruitment_targets;
        if (t == null || typeof t !== 'object') return false;
        const n = t.total ?? t.target_enrollment ?? t.n ?? t.goal;
        return n != null && n !== '';
    }, [recruitment_targets]);

    const timelinePreview = useMemo(() => {
        if (projected_timeline == null) return '—';
        if (typeof projected_timeline === 'string') {
            const line = projected_timeline.split('\n')[0];
            return line.length > 48 ? `${line.slice(0, 48)}…` : line;
        }
        if (typeof projected_timeline === 'object') {
            const entries = Object.entries(projected_timeline).slice(0, 2);
            return entries.map(([k, v]) => `${k}: ${v}`).join(' · ') || '—';
        }
        return String(projected_timeline);
    }, [projected_timeline]);

    const diversitySummary = useMemo(() => {
        if (equity.length > 0) return `${equity.length} equity note(s)`;
        const dm = diversity_metrics;
        if (dm && typeof dm === 'object' && Object.keys(dm).length > 0) {
            return Object.entries(dm)
                .slice(0, 2)
                .map(([k, v]) => `${String(k).replace(/_/g, ' ')}: ${v}`)
                .join(' · ');
        }
        return '—';
    }, [equity, diversity_metrics]);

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>
                    Running Recruitment Analysis...
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    {loading ? 'Syncing trial outputs…' : 'Building outreach materials and enrollment strategy...'}
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath && (
                <Alert severity="success" sx={{ mb: 2 }}>
                    Approved — advancing to {autoAdvance.nextPageLabel} in a few seconds...
                </Alert>
            )}

            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="recruitment_agent"
                agentOutput={result}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.recruitment_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.recruitment_agent}
            />
            <AgentReviewBar
                agentName="recruitment_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.recruitment_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.recruitment_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.recruitment_agent}
                rerunCount={pipelineState?.rerun_counts?.recruitment_agent || 0}
            />
            <AgentAuditBanner
                agentName="recruitment_agent"
                rerunCount={pipelineState?.rerun_counts?.recruitment_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <AgentExplainer>
                This page contains patient-facing recruitment materials — messaging, outreach channels, and diversity considerations. Review these for accuracy and tone before using them to recruit participants.
            </AgentExplainer>

            <AgentReasoningCard
                agentName="recruitment_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>Recruitment</Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                <ExplainableLabel term="ICF">Patient-facing messaging</ExplainableLabel>
                , channels, and enrollment planning
            </Typography>

            <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={6} sm={3}>
                    <StatCard
                        title="Strategies"
                        value={strategies.length}
                        subtitle="Recruitment approaches"
                        icon={<GroupsIcon />}
                        color={PALETTE.teal}
                        bgColor={PALETTE.tealBg}
                    />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard
                        title="Channels"
                        value={channels.length}
                        subtitle="Outreach touchpoints"
                        icon={<EmailIcon />}
                        color={PALETTE.navy}
                        bgColor={PALETTE.infoBg}
                    />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard
                        title="Diversity & equity"
                        value={equity.length > 0 ? equity.length : (Object.keys(diversity_metrics || {}).length || '—')}
                        subtitle={diversitySummary}
                        icon={<CampaignIcon />}
                        color={PALETTE.success}
                        bgColor={PALETTE.successBg}
                    />
                </Grid>
                <Grid item xs={6} sm={3}>
                    <StatCard
                        title="Enrollment target"
                        value={targetLabel}
                        subtitle={timelinePreview !== '—' ? timelinePreview : 'Timeline TBD'}
                        icon={<CampaignIcon />}
                        color={PALETTE.slate}
                        bgColor={PALETTE.bgAlt}
                    />
                </Grid>
            </Grid>

            {!hasNumericEnrollmentTarget && (
                <Alert severity="info" sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.85rem' } }}>
                    Enrollment target not available — set this in the protocol configuration.
                </Alert>
            )}

            <Paper sx={{ p: 2.5, borderRadius: 2, mb: 2.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                    <CampaignIcon sx={{ color: PALETTE.teal, fontSize: 22 }} />
                    <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                        Strategy details
                    </Typography>
                </Box>

                {strategies.length === 0 && Object.keys(patientSummary).length === 0 ? (
                    <Alert severity="info" sx={{ '& .MuiAlert-message': { fontSize: '0.85rem' } }}>
                        No structured strategies returned. Review the agent output in the modal or check pipeline logs.
                    </Alert>
                ) : strategies.length === 0 ? (
                    <>
                        {patientSummary.title && (
                            <Typography variant="h6" fontWeight={700} sx={{ mb: 1.5, color: PALETTE.navy }}>{patientSummary.title}</Typography>
                        )}
                        {[
                            { label: 'What is this study?', value: patientSummary.what_is_study },
                            { label: 'Who can participate?', value: patientSummary.who_can_participate },
                            { label: 'What to expect', value: patientSummary.what_to_expect },
                            { label: 'Risks & benefits', value: patientSummary.risks_benefits },
                        ].filter((s) => s.value).map((section, i) => (
                            <Box key={i} sx={{ mb: 2 }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5, color: PALETTE.teal }}>{section.label}</Typography>
                                <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{section.value}</Typography>
                            </Box>
                        ))}
                    </>
                ) : (
                    strategies.map((s, i) => (
                        <Box
                            key={i}
                            sx={{
                                mb: 2,
                                pb: 2,
                                borderBottom: i < strategies.length - 1 ? `1px solid ${PALETTE.borderLight}` : 'none',
                            }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy }}>
                                    {s.name || s.title || `Strategy ${i + 1}`}
                                </Typography>
                                {s.priority && (
                                    <Chip
                                        label={s.priority}
                                        size="small"
                                        sx={{
                                            height: 22,
                                            fontSize: '0.65rem',
                                            fontWeight: 700,
                                            bgcolor: PALETTE.tealBg,
                                            color: PALETTE.teal,
                                        }}
                                    />
                                )}
                            </Box>
                            <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                                {s.description || s.summary || s.detail || Object.entries(s).filter(([k]) => !['name','type','priority','tactics'].includes(k)).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}
                            </Typography>
                            {Array.isArray(s.tactics) && s.tactics.length > 0 && (
                                <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                    {s.tactics.map((t, j) => (
                                        <Chip key={j} label={typeof t === 'string' ? t : t.name || JSON.stringify(t)} size="small" sx={{ height: 22, fontSize: '0.65rem' }} />
                                    ))}
                                </Box>
                            )}
                        </Box>
                    ))
                )}
            </Paper>

            {(channels.length > 0 || Object.keys(outreach).length > 0) && (
                <Paper sx={{ p: 2.5, borderRadius: 2, mb: 2.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <EmailIcon sx={{ color: PALETTE.info, fontSize: 22 }} />
                        <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                            Communication channels
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
                        {channels.map((c, i) => (
                            <Chip
                                key={i}
                                icon={<EmailIcon sx={{ fontSize: 16 }} />}
                                label={c.label || c.type || c.channel || `Channel ${i + 1}`}
                                sx={{ fontWeight: 600, bgcolor: PALETTE.infoBg, color: PALETTE.navy }}
                            />
                        ))}
                    </Box>
                    {outreach.email_subject && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5, flexWrap: 'wrap' }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">
                                EMAIL SUBJECT
                            </Typography>
                            <IconButton
                                size="small"
                                aria-label="Copy email subject"
                                onClick={() => {
                                    navigator.clipboard.writeText(outreach.email_subject);
                                    setCopied('email_subject');
                                    setTimeout(() => setCopied(''), 2000);
                                }}
                            >
                                <ContentCopyIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                            {copied === 'email_subject' && (
                                <Typography variant="caption" sx={{ color: PALETTE.success, fontWeight: 600 }}>Copied!</Typography>
                            )}
                        </Box>
                    )}
                    {outreach.email_subject && (
                        <Typography variant="body2" sx={{ mb: 1.5, fontWeight: 600, color: PALETTE.navy }}>{outreach.email_subject}</Typography>
                    )}
                    {outreach.email_body && (
                        <>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5, flexWrap: 'wrap' }}>
                                <Typography variant="caption" fontWeight={700} color="text.secondary">
                                    EMAIL BODY
                                </Typography>
                                <IconButton
                                    size="small"
                                    aria-label="Copy email body"
                                    onClick={() => {
                                        navigator.clipboard.writeText(outreach.email_body);
                                        setCopied('email_body');
                                        setTimeout(() => setCopied(''), 2000);
                                    }}
                                >
                                    <ContentCopyIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                                {copied === 'email_body' && (
                                    <Typography variant="caption" sx={{ color: PALETTE.success, fontWeight: 600 }}>Copied!</Typography>
                                )}
                            </Box>
                            <Typography variant="body2" sx={{ color: PALETTE.slate, whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{outreach.email_body}</Typography>
                        </>
                    )}
                    {outreach.sms_message && (
                        <Alert severity="success" sx={{ mt: 2, py: 0.5, bgcolor: PALETTE.successBg, color: PALETTE.success, '& .MuiAlert-icon': { color: PALETTE.success } }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap', mb: 0.5 }}>
                                <Typography variant="caption" fontWeight={700}>SMS</Typography>
                                <IconButton
                                    size="small"
                                    aria-label="Copy SMS message"
                                    onClick={() => {
                                        navigator.clipboard.writeText(outreach.sms_message);
                                        setCopied('sms_message');
                                        setTimeout(() => setCopied(''), 2000);
                                    }}
                                >
                                    <ContentCopyIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                                {copied === 'sms_message' && (
                                    <Typography variant="caption" sx={{ color: PALETTE.success, fontWeight: 600 }}>Copied!</Typography>
                                )}
                            </Box>
                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{outreach.sms_message}</Typography>
                        </Alert>
                    )}
                </Paper>
            )}

            {(diversityMetricEntries.length > 0 || equity.length > 0) && (
                <Paper sx={{ p: 2.5, borderRadius: 2, border: `1px solid ${PALETTE.successBorder}` }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                        <GroupsIcon sx={{ color: PALETTE.success, fontSize: 22 }} />
                        <Typography variant="subtitle1" fontWeight={700} sx={{ color: PALETTE.navy }}>
                            Diversity & inclusion
                        </Typography>
                    </Box>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 2, lineHeight: 1.6 }}>
                        Each tag names a metric or theme from the agent output; the sentence under it explains what to verify in <ExplainableLabel term="ICF">patient-facing materials</ExplainableLabel>, channels, and site selection.
                    </Typography>
                    {diversityMetricEntries.map(([key, value]) => (
                        <Box key={key} sx={{ mb: 2 }}>
                            <Chip
                                label={humanizeMetricKey(key)}
                                size="small"
                                sx={{
                                    height: 24,
                                    fontWeight: 700,
                                    fontSize: '0.7rem',
                                    bgcolor: PALETTE.successBg,
                                    color: PALETTE.success,
                                }}
                            />
                            <Typography variant="body2" sx={{ mt: 0.75, color: PALETTE.slate, lineHeight: 1.65 }}>
                                {diversityMetricExplanation(key, value)}
                            </Typography>
                        </Box>
                    ))}
                    {equity.map((line, i) => (
                        <Box key={i} sx={{ mb: 2 }}>
                            <Chip
                                label={equityConsiderationChipLabel(line, i)}
                                size="small"
                                sx={{
                                    height: 'auto',
                                    py: 0.5,
                                    fontWeight: 700,
                                    fontSize: '0.7rem',
                                    bgcolor: PALETTE.infoBg,
                                    color: PALETTE.navy,
                                    '& .MuiChip-label': { whiteSpace: 'normal' },
                                }}
                            />
                            <Typography variant="body2" sx={{ mt: 0.75, color: PALETTE.slate, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                                {equityConsiderationBody(line)}
                            </Typography>
                        </Box>
                    ))}
                </Paper>
            )}

            {patientSummary.contact_info && (
                <Paper sx={{ p: 2, mt: 2, borderRadius: 2 }}>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1 }}>Contact & next steps</Typography>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{patientSummary.contact_info}</Typography>
                </Paper>
            )}
        </Box>
    );
}
