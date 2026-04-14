import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, LinearProgress, Alert, CircularProgress,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
} from '@mui/material';
import BiotechIcon from '@mui/icons-material/Biotech';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import MedicationIcon from '@mui/icons-material/Medication';
import ShieldIcon from '@mui/icons-material/Shield';
import SpeedIcon from '@mui/icons-material/Speed';
import HubIcon from '@mui/icons-material/Hub';
import VerifiedIcon from '@mui/icons-material/Verified';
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


const RISK_COLOR = { low: PALETTE.success, moderate: PALETTE.warning, high: PALETTE.error, unknown: PALETTE.slateMuted };
const RISK_BG = { low: PALETTE.successBg, moderate: PALETTE.warningBg, high: PALETTE.errorBg, unknown: PALETTE.bgAlt };

export default function UserInSilicoPage() {
    const { trialId } = useParams();
    const navigate = useNavigate();
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);
    const [showTransition, setShowTransition] = useState(false);
    const [transitionDone, setTransitionDone] = useState(false);

    const { completedAgents, pendingGates, agentOutputs, loading, getAgentOutput, runningAgents, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'insilico_agent', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    useEffect(() => {
        if (autoAdvance.shouldAutoAdvance && autoAdvance.nextPagePath) {
            const t = setTimeout(() => navigate(autoAdvance.nextPagePath), 4000);
            return () => clearTimeout(t);
        }
    }, [autoAdvance.shouldAutoAdvance, autoAdvance.nextPagePath, navigate]);

    const isComplete = completedAgents.includes('insilico_agent');
    const isRunning = runningAgents.includes('insilico_agent');
    const data = getAgentOutput('insilico_agent');
    const hasData = data && Object.keys(data).length > 0;
    const laterAgentDone = completedAgents.includes('patient_matcher') || completedAgents.includes('enrollment_agent') || completedAgents.includes('recruitment_agent');
    const wasSkipped = !isComplete && !loading && laterAgentDone;
    const [wasAlreadyComplete] = useState(() => completedAgents.includes('insilico_agent'));

    useEffect(() => {
        if (wasAlreadyComplete) {
            setTransitionDone(true);
            return;
        }
        if ((isComplete || hasData) && !transitionDone && !showTransition) {
            setShowTransition(true);
            const t = setTimeout(() => { setShowTransition(false); setTransitionDone(true); }, 1500);
            return () => clearTimeout(t);
        }
    }, [isComplete, hasData, wasAlreadyComplete, transitionDone, showTransition]);

    const ddi = data?.ddi_analysis || {};
    const tox = data?.toxicity_profile || {};
    const pkpd = data?.pkpd_estimates || {};
    const targets = data?.molecular_targets || [];
    const signals = data?.safety_signals || [];
    const umls = data?.umls_entities || {};
    const openfda = data?.openfda_data || {};
    const overallRisk = (data?.overall_risk || 'unknown').toLowerCase();

    const isFlaggedReanalyzing = feedbackSent.insilico_agent === 'flagged' && !isComplete;

    if (!isComplete && !hasData && !wasSkipped) {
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
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>Running In-Silico Analysis</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>DDI checks, toxicity prediction, PK/PD simulation...</Typography>
            </Box>
        );
    }

    if (showTransition && !transitionDone) {
        return (
            <Box sx={{ textAlign: 'center', py: 8 }}>
                <CheckCircleIcon sx={{ fontSize: 48, color: PALETTE.success, mb: 2 }} />
                <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy }}>
                    In-Silico Analysis Complete
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    Loading results...
                </Typography>
                <LinearProgress sx={{ mt: 3, mx: 'auto', maxWidth: 300, height: 4, borderRadius: 2, '& .MuiLinearProgress-bar': { bgcolor: PALETTE.teal } }} />
            </Box>
        );
    }

    if (wasSkipped && !hasData) {
        return (
            <Box sx={{ textAlign: 'center', py: 8 }}>
                <BiotechIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 2 }} />
                <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy }}>In-Silico Analysis Skipped</Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate, maxWidth: 400, mx: 'auto' }}>
                    This step was skipped during pipeline execution. The trial proceeded to the next stage automatically.
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            {autoAdvance.shouldAutoAdvance && (
                <Alert severity="success" sx={{ mb: 2 }} icon={<CheckCircleIcon />}><strong>In-Silico Analysis — Approved</strong>. Advancing...</Alert>
            )}
            <ReviewModal open={autoAdvance.shouldShowModal && !modalDismissed} agentName="insilico_agent" agentOutput={data}
                action={autoAdvance.action} stopReason={autoAdvance.stopReason}
                onApprove={handleApprove} onReject={handleReject} onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.insilico_agent}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.insilico_agent} />
            <AgentReviewBar
                agentName="insilico_agent"
                isComplete={isComplete}
                feedbackSent={feedbackSent.insilico_agent}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.insilico_agent}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.insilico_agent}
                rerunCount={pipelineState?.rerun_counts?.insilico_agent || 0}
            />
            <AgentAuditBanner
                agentName="insilico_agent"
                rerunCount={pipelineState?.rerun_counts?.insilico_agent || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>In-Silico Analysis</Typography>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 2 }}>
                <ExplainableLabel term="DDI">DDI</ExplainableLabel> risk, toxicity, <ExplainableLabel term="PK/PD">PK/PD</ExplainableLabel>, molecular targets from <ExplainableLabel term="UMLS">UMLS</ExplainableLabel> + <ExplainableLabel term="FAERS">OpenFDA FAERS</ExplainableLabel>
            </Typography>

            <AgentExplainer>
                This analysis predicts how the study drug interacts with other medications, its toxicity profile, and pharmacological behavior. Review for any high-risk interactions or safety concerns before proceeding.
            </AgentExplainer>

            <AgentReasoningCard
                agentName="insilico_agent"
                reasoning={data?.reasoning || data?.result?.reasoning}
                action={autoAdvance.action}
                duration={data?.duration_ms}
            />

            <Paper elevation={0} sx={{ p: 1.5, mb: 2.5, bgcolor: PALETTE.bgAlt, border: `1px solid ${PALETTE.border}`, borderRadius: 2 }}>
                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.navy, display: 'block', mb: 1 }}>Risk Level Legend</Typography>
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                    {[
                        { level: 'Low', color: PALETTE.success, bg: PALETTE.successBg, desc: 'Minimal concern — standard monitoring' },
                        { level: 'Moderate', color: PALETTE.warning, bg: PALETTE.warningBg, desc: 'Requires clinical attention — review before proceeding' },
                        { level: 'High', color: PALETTE.error, bg: PALETTE.errorBg, desc: 'Significant risk — escalate to safety team' },
                    ].map((r) => (
                        <Box key={r.level} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <Chip label={r.level} size="small" sx={{ bgcolor: r.bg, color: r.color, fontWeight: 700, fontSize: '0.7rem' }} />
                            <Typography variant="caption" sx={{ color: PALETTE.slate }}>{r.desc}</Typography>
                        </Box>
                    ))}
                </Box>
            </Paper>

            <Grid container spacing={2.5}>
                <Grid item xs={12}>
                    <Paper sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                        <Box>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>DRUG</Typography>
                            <Typography variant="h6" fontWeight={700}>{data.drug_name || 'Unknown'}</Typography>
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>OVERALL RISK</Typography>
                            <Chip label={overallRisk.toUpperCase()} sx={{ bgcolor: RISK_BG[overallRisk], color: RISK_COLOR[overallRisk], fontWeight: 700 }} />
                        </Box>
                        {openfda?.pharm_classes?.length > 0 && (
                            <Box>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>PHARMACOLOGICAL CLASS</Typography>
                                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5 }}>
                                    {openfda.pharm_classes.map((c, i) => (
                                        <Chip key={i} label={c} size="small" sx={{ bgcolor: PALETTE.infoBg, color: PALETTE.info, fontSize: '0.7rem' }} />
                                    ))}
                                </Box>
                            </Box>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, height: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <MedicationIcon sx={{ color: PALETTE.error, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}><ExplainableLabel term="DDI">Drug-Drug Interactions</ExplainableLabel></Typography>
                            {ddi.risk_level && <Chip label={ddi.risk_level} size="small" sx={{ ml: 'auto', bgcolor: RISK_BG[ddi.risk_level?.toLowerCase()], color: RISK_COLOR[ddi.risk_level?.toLowerCase()], fontWeight: 700 }} />}
                        </Box>
                        {(ddi.interactions || []).length > 0 ? (
                            <TableContainer>
                                <Table size="small">
                                    <TableHead><TableRow>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Drug Pair</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Mechanism</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem' }}>Risk</TableCell>
                                    </TableRow></TableHead>
                                    <TableBody>
                                        {ddi.interactions.map((int, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{(int.drug_pair || []).join(' + ')}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{int.mechanism}</TableCell>
                                                <TableCell><Chip label={int.risk || 'unknown'} size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600 }} /></TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        ) : <Typography variant="body2" color="text.secondary">No interactions identified.</Typography>}
                        {(ddi.prohibited_combinations || []).length > 0 && (
                            <Box sx={{ mt: 2 }}>
                                <Typography variant="caption" fontWeight={700} color="error">PROHIBITED</Typography>
                                {ddi.prohibited_combinations.map((c, i) => <Alert key={i} severity="error" sx={{ mt: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>{c}</Alert>)}
                            </Box>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={6}>
                    <Paper sx={{ p: 2.5, height: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <ShieldIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}>Toxicity Profile</Typography>
                            {tox.overall_risk && <Chip label={tox.overall_risk} size="small" sx={{ ml: 'auto', bgcolor: RISK_BG[tox.overall_risk?.toLowerCase()], color: RISK_COLOR[tox.overall_risk?.toLowerCase()], fontWeight: 700 }} />}
                        </Box>
                        {tox.risk_score != null && (
                            <Box sx={{ mb: 2 }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                                    <Typography variant="caption" fontWeight={600}>Risk Score</Typography>
                                    <Typography variant="caption" fontWeight={700}>{(tox.risk_score * 100).toFixed(0)}%</Typography>
                                </Box>
                                <LinearProgress variant="determinate" value={tox.risk_score * 100}
                                    sx={{ height: 8, borderRadius: 4, bgcolor: 'rgba(0,0,0,0.06)', '& .MuiLinearProgress-bar': { borderRadius: 4, bgcolor: tox.risk_score > 0.6 ? PALETTE.error : tox.risk_score > 0.3 ? PALETTE.warning : PALETTE.success } }} />
                            </Box>
                        )}
                        {tox.lipinski_violations != null && <Typography variant="body2" sx={{ mb: 1.5 }}><ExplainableLabel term="Lipinski">Lipinski Violations</ExplainableLabel>: <strong>{tox.lipinski_violations}</strong> / 4</Typography>}
                        {(tox.risk_factors || []).length > 0 && (
                            <Box>
                                <Typography variant="caption" fontWeight={700} color="text.secondary">RISK FACTORS</Typography>
                                {tox.risk_factors.map((r, i) => (
                                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                                        <WarningAmberIcon sx={{ fontSize: 14, color: PALETTE.warning }} />
                                        <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>{r}</Typography>
                                    </Box>
                                ))}
                            </Box>
                        )}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 2.5, height: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <SpeedIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}><ExplainableLabel term="PK/PD">PK/PD</ExplainableLabel> Estimates</Typography>
                        </Box>
                        {[
                            { label: 'Half-life', value: pkpd.half_life_hours ? `${pkpd.half_life_hours} hours` : 'N/A' },
                            { label: 'Bioavailability', value: pkpd.bioavailability || 'N/A' },
                            { label: 'Route', value: pkpd.route || 'N/A' },
                            { label: 'Dosing', value: pkpd.dosing_recommendation || 'N/A' },
                        ].map((item, i) => (
                            <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 1, borderBottom: i < 3 ? `1px solid ${PALETTE.borderLight}` : 'none' }}>
                                <Typography variant="body2" color="text.secondary" fontWeight={600}>{item.label}</Typography>
                                <Typography variant="body2" fontWeight={600} sx={{ textAlign: 'right', maxWidth: '60%' }}>{item.value}</Typography>
                            </Box>
                        ))}
                    </Paper>
                </Grid>

                <Grid item xs={12} md={8}>
                    <Paper sx={{ p: 2.5, height: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <HubIcon sx={{ color: PALETTE.agent, fontSize: 20 }} />
                            <Typography variant="subtitle1" fontWeight={700}>Molecular Targets</Typography>
                            <Chip label={targets.length} size="small" sx={{ ml: 'auto', bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700 }} />
                        </Box>
                        {targets.length > 0 ? (
                            <TableContainer sx={{ maxHeight: 300 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead><TableRow>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Target</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Mechanism</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>Confidence</TableCell>
                                        <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', bgcolor: PALETTE.agentBg }}>UMLS CUI</TableCell>
                                    </TableRow></TableHead>
                                    <TableBody>
                                        {targets.map((t, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{t.target}</TableCell>
                                                <TableCell sx={{ fontSize: '0.8rem' }}>{t.mechanism}</TableCell>
                                                <TableCell><Chip label={t.confidence || 'N/A'} size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, bgcolor: t.confidence === 'high' ? PALETTE.successBg : PALETTE.warningBg, color: t.confidence === 'high' ? PALETTE.success : PALETTE.warning }} /></TableCell>
                                                <TableCell sx={{ fontSize: '0.75rem', fontFamily: 'monospace' }}>{t.umls_cui || '-'}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        ) : <Typography variant="body2" color="text.secondary">No molecular targets identified.</Typography>}
                    </Paper>
                </Grid>

                {signals.length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.warningBorder}` }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                <WarningAmberIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Safety Signals</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                {signals.map((s, i) => <Chip key={i} label={s} sx={{ bgcolor: PALETTE.warningBg, color: PALETTE.warning, fontWeight: 600 }} />)}
                            </Box>
                        </Paper>
                    </Grid>
                )}

                {(openfda?.ae_frequency_top10 || []).length > 0 && (
                    <Grid item xs={12}>
                        <Paper sx={{ p: 2.5 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                <VerifiedIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                <Typography variant="subtitle1" fontWeight={700}>Real-World AE Frequency (<ExplainableLabel term="FAERS">OpenFDA FAERS</ExplainableLabel>)</Typography>
                                <Chip label="FDA Data" size="small" sx={{ ml: 'auto', bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 700 }} />
                            </Box>
                            <TableContainer>
                                <Table size="small">
                                    <TableHead><TableRow>
                                        <TableCell sx={{ fontWeight: 700 }}>Rank</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Adverse Reaction</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>FAERS Count</TableCell>
                                    </TableRow></TableHead>
                                    <TableBody>
                                        {openfda.ae_frequency_top10.map((ae, i) => (
                                            <TableRow key={i} hover>
                                                <TableCell sx={{ fontWeight: 600 }}>#{i + 1}</TableCell>
                                                <TableCell>{ae.reaction}</TableCell>
                                                <TableCell sx={{ fontWeight: 600 }}>{ae.count?.toLocaleString()}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                            <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: PALETTE.slateMuted, fontStyle: 'italic' }}>
                                Source: FDA Adverse Event Reporting System (FAERS) — data retrieved via openFDA API{openfda.query_date ? ` on ${openfda.query_date}` : ''}
                            </Typography>
                        </Paper>
                    </Grid>
                )}
            </Grid>

        </Box>
    );
}
