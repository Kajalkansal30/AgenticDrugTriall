import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, LinearProgress, Alert, CircularProgress, Tooltip,
} from '@mui/material';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import PublicIcon from '@mui/icons-material/Public';
import PersonIcon from '@mui/icons-material/Person';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import InfoIcon from '@mui/icons-material/Info';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import HistoryIcon from '@mui/icons-material/History';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';


export default function UserSitesPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'site_selector', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('site_selector');
    const isRunning = runningAgents.includes('site_selector');
    const data = getAgentOutput('site_selector');
    const sites = data?.sites || [];
    const dataSource = data?.data_source || '';

    const isFlaggedReanalyzing = feedbackSent.site_selector === 'flagged' && !isComplete;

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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Evaluating Trial Sites</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>Searching ClinicalTrials.gov for sites from prior studies...</Typography>
            </Box>
        );
    }

    const isAwaiting = data?.status === 'awaiting_data' || data?.status === 'criteria_only';

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}><strong>Site Selection — Approved</strong>. Advancing...</Alert>
            )}
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="site_selector" agentOutput={data}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.site_selector}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.site_selector} />
            <AgentReviewBar
                agentName="site_selector"
                isComplete={isComplete}
                feedbackSent={feedbackSent.site_selector}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.site_selector}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.site_selector}
                rerunCount={pipelineState?.rerun_counts?.site_selector || 0}
            />
            <AgentAuditBanner
                agentName="site_selector"
                rerunCount={pipelineState?.rerun_counts?.site_selector || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>Site Selection</Typography>
                {dataSource === 'clinicaltrials_gov' && (
                    <Chip icon={<PublicIcon sx={{ fontSize: 14 }} />} label="ClinicalTrials.gov" size="small"
                        sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700 }} />
                )}
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                Candidate sites identified from prior studies, ranked by protocol fit
            </Typography>

            {isAwaiting ? (
                <>
                    <Alert severity="info" sx={{ mb: 3 }}>
                        <Typography variant="body2" fontWeight={600}>{data.message || 'No registered sites found. Criteria-based recommendations provided.'}</Typography>
                        {data.data_source && data.data_source !== 'none' && data.data_source !== 'protocol_analysis' && (
                            <Typography variant="caption" sx={{ display: 'block', mt: 0.5, opacity: 0.8 }}>
                                Source: {data.data_source.replace(/_/g, ' ')}
                            </Typography>
                        )}
                    </Alert>

                    {data.site_criteria && (
                        <Grid container spacing={2.5}>
                            {data.site_criteria.therapeutic_expertise && (
                                <Grid item xs={12} md={6}>
                                    <Paper sx={{ p: 2.5, height: '100%' }}>
                                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.teal, letterSpacing: 0.5 }}>THERAPEUTIC EXPERTISE</Typography>
                                        <Typography variant="body2" sx={{ mt: 1 }}>
                                            {Array.isArray(data.site_criteria.therapeutic_expertise)
                                                ? data.site_criteria.therapeutic_expertise.join(', ')
                                                : data.site_criteria.therapeutic_expertise}
                                        </Typography>
                                    </Paper>
                                </Grid>
                            )}
                            {data.site_criteria.geographic_regions && (
                                <Grid item xs={12} md={6}>
                                    <Paper sx={{ p: 2.5, height: '100%' }}>
                                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.teal, letterSpacing: 0.5 }}>GEOGRAPHIC REGIONS</Typography>
                                        <Typography variant="body2" sx={{ mt: 1 }}>
                                            {Array.isArray(data.site_criteria.geographic_regions)
                                                ? data.site_criteria.geographic_regions.join(', ')
                                                : data.site_criteria.geographic_regions}
                                        </Typography>
                                    </Paper>
                                </Grid>
                            )}
                            {(data.site_criteria.minimum_requirements || []).length > 0 && (
                                <Grid item xs={12} md={6}>
                                    <Paper sx={{ p: 2.5, height: '100%' }}>
                                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.teal, letterSpacing: 0.5 }}>MINIMUM REQUIREMENTS</Typography>
                                        {data.site_criteria.minimum_requirements.map((req, j) => (
                                            <Box key={j} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, mt: 0.75 }}>
                                                <CheckCircleIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} />
                                                <Typography variant="body2">{req}</Typography>
                                            </Box>
                                        ))}
                                    </Paper>
                                </Grid>
                            )}
                            {(data.site_criteria.recommended_site_types || []).length > 0 && (
                                <Grid item xs={12} md={6}>
                                    <Paper sx={{ p: 2.5, height: '100%' }}>
                                        <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.teal, letterSpacing: 0.5 }}>RECOMMENDED SITE TYPES</Typography>
                                        {data.site_criteria.recommended_site_types.map((t, j) => (
                                            <Box key={j} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, mt: 0.75 }}>
                                                <LocationOnIcon sx={{ fontSize: 14, color: PALETTE.info, mt: 0.3 }} />
                                                <Typography variant="body2">{t}</Typography>
                                            </Box>
                                        ))}
                                    </Paper>
                                </Grid>
                            )}
                        </Grid>
                    )}

                    {data.selection_rationale && (
                        <Paper sx={{ p: 2, mt: 2, bgcolor: PALETTE.bgAlt }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">SELECTION RATIONALE</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{data.selection_rationale}</Typography>
                        </Paper>
                    )}
                </>
            ) : (
                <>
                    {data.provenance && (
                        <Alert severity="info" icon={<HistoryIcon />} sx={{ mb: 2 }}>
                            <Typography variant="body2" fontWeight={600}>
                                These sites are from prior studies on ClinicalTrials.gov — not pre-assigned to this trial.
                            </Typography>
                            <Typography variant="caption" sx={{ display: 'block', mt: 0.5 }}>
                                {data.provenance.same_drug_sites > 0 && `${data.provenance.same_drug_sites} site(s) from prior trials of the same drug. `}
                                {data.provenance.same_indication_sites > 0 && `${data.provenance.same_indication_sites} site(s) from same-indication studies. `}
                                {data.provenance.broad_match_sites > 0 && `${data.provenance.broad_match_sites} site(s) from broadly related studies.`}
                            </Typography>
                        </Alert>
                    )}
                    <Paper sx={{ p: 2.5, mb: 2.5, display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                        <Box>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>SITES EVALUATED</Typography>
                            <Typography variant="h5" fontWeight={700}>{data.total_evaluated || sites.length}</Typography>
                        </Box>
                        <Box>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>RECOMMENDED</Typography>
                            <Typography variant="h5" fontWeight={700} color="success.main">{sites.length}</Typography>
                        </Box>
                        {data.geographic_coverage && (
                            <Box sx={{ flex: 1, minWidth: 200 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>GEOGRAPHIC COVERAGE</Typography>
                                <Typography variant="body2">{data.geographic_coverage}</Typography>
                            </Box>
                        )}
                    </Paper>

                    {sites.length === 0 && (
                        <Paper sx={{ p: 5, textAlign: 'center', borderRadius: 2, mb: 2 }}>
                            <LocationOnIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 2 }} />
                            <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy, mb: 1 }}>
                                No sites recommended
                            </Typography>
                            <Typography variant="body2" sx={{ color: PALETTE.slate, maxWidth: 400, mx: 'auto' }}>
                                The agent did not find matching sites from prior studies. This is common for novel compounds with no registered trials.
                            </Typography>
                        </Paper>
                    )}

                    {sites.map((site, i) => (
                        <Paper key={i} sx={{ p: 2.5, mb: 1.5, border: `1px solid ${i === 0 ? PALETTE.tealBorder : PALETTE.border}`, position: 'relative', overflow: 'hidden' }}>
                            {i === 0 && <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, bgcolor: PALETTE.teal }} />}
                            <Grid container spacing={2} alignItems="center">
                                <Grid item xs={12} md={5}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                        <Chip label={`#${site.rank || i + 1}`} sx={{ bgcolor: i === 0 ? PALETTE.tealBg : PALETTE.bgAlt, color: i === 0 ? PALETTE.teal : PALETTE.slate, fontWeight: 700 }} />
                                        <Box>
                                            <Typography variant="subtitle1" fontWeight={700}>{site.site_name || site.facility}</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                <LocationOnIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                                <Typography variant="body2" color="text.secondary">{site.location}</Typography>
                                            </Box>
                                        </Box>
                                    </Box>
                                </Grid>
                                <Grid item xs={6} md={2}>
                                    {site.investigator && (
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <PersonIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{site.investigator}</Typography>
                                        </Box>
                                    )}
                                </Grid>
                                <Grid item xs={6} md={2}>
                                    {site.fit_score != null && (
                                        <Box>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>FIT SCORE</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.3 }}>
                                                <LinearProgress variant="determinate" value={site.fit_score * 100}
                                                    sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 3, bgcolor: site.fit_score > 0.7 ? PALETTE.success : PALETTE.warning } }} />
                                                <Typography variant="caption" fontWeight={700}>{(site.fit_score * 100).toFixed(0)}%</Typography>
                                            </Box>
                                        </Box>
                                    )}
                                </Grid>
                                <Grid item xs={12} md={3}>
                                    {site.provenance && (
                                        <Tooltip title={
                                            site.provenance === 'same_drug'
                                                ? `From a prior trial of the same drug${site.source_study ? ` (${site.source_study})` : ''}`
                                                : site.provenance === 'same_indication'
                                                ? `From a trial of a different drug for the same condition${site.source_study ? ` (${site.source_study})` : ''}`
                                                : `From a broadly related study${site.source_study ? ` (${site.source_study})` : ''}`
                                        }>
                                            <Chip
                                                label={site.provenance === 'same_drug' ? 'Same Drug' : site.provenance === 'same_indication' ? 'Same Indication' : 'Related'}
                                                size="small"
                                                sx={{
                                                    mr: 0.5, mb: 0.5, fontWeight: 600, fontSize: '0.7rem',
                                                    bgcolor: site.provenance === 'same_drug' ? PALETTE.successBg : site.provenance === 'same_indication' ? PALETTE.infoBg : PALETTE.bgAlt,
                                                    color: site.provenance === 'same_drug' ? PALETTE.success : site.provenance === 'same_indication' ? PALETTE.info : PALETTE.slate,
                                                }}
                                            />
                                        </Tooltip>
                                    )}
                                    {site.registration_status && <Chip label={site.registration_status} size="small" sx={{ mr: 0.5, mb: 0.5, bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 600, fontSize: '0.7rem' }} />}
                                    {site.estimated_enrollment_rate && <Chip label={site.estimated_enrollment_rate} size="small" sx={{ mb: 0.5, bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 600, fontSize: '0.7rem' }} />}
                                </Grid>
                                {((site.strengths || []).length > 0 || (site.risks || []).length > 0) && (
                                    <Grid item xs={12}>
                                        <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', mt: 0.5 }}>
                                            {(site.strengths || []).length > 0 && (
                                                <Box sx={{ flex: 1, minWidth: 200 }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.success }}>STRENGTHS</Typography>
                                                    {site.strengths.map((s, j) => (
                                                        <Box key={j} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                            <CheckCircleIcon sx={{ fontSize: 12, color: PALETTE.success }} />
                                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{s}</Typography>
                                                        </Box>
                                                    ))}
                                                </Box>
                                            )}
                                            {(site.risks || []).length > 0 && (
                                                <Box sx={{ flex: 1, minWidth: 200 }}>
                                                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.warning }}>RISKS</Typography>
                                                    {site.risks.map((r, j) => (
                                                        <Box key={j} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                            <InfoIcon sx={{ fontSize: 12, color: PALETTE.warning }} />
                                                            <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{r}</Typography>
                                                        </Box>
                                                    ))}
                                                </Box>
                                            )}
                                        </Box>
                                    </Grid>
                                )}
                            </Grid>
                        </Paper>
                    ))}

                    {data.selection_rationale && (
                        <Paper sx={{ p: 2, mt: 1, bgcolor: PALETTE.bgAlt }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">SELECTION RATIONALE</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{data.selection_rationale}</Typography>
                        </Paper>
                    )}
                </>
            )}

        </Box>
    );
}
