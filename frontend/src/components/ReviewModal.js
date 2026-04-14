import React, { useState } from 'react';
import {
    Dialog, DialogTitle, DialogContent, DialogActions, Box, Typography,
    Button, TextField, LinearProgress, Chip, Alert, CircularProgress, Divider,
} from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import InfoIcon from '@mui/icons-material/Info';
import ThumbUpIcon from '@mui/icons-material/ThumbUp';
import FlagIcon from '@mui/icons-material/Flag';
import VisibilityIcon from '@mui/icons-material/Visibility';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import PALETTE from '../constants/colors';

const AGENT_LABELS = {
    fda_extractor: 'FDA Form Extraction',
    protocol_designer: 'Eligibility Criteria',
    insilico_agent: 'In-Silico Analysis',
    site_selector: 'Site Selection',
    patient_matcher: 'Patient Screening',
    enrollment_agent: 'Enrollment',
    safety_monitor: 'Safety Monitoring',
    recruitment_agent: 'Recruitment Strategy',
    data_quality_agent: 'Data Quality Review',
    dsmb_agent: 'DSMB Interim Analysis',
    regulatory_agent: 'Regulatory Compliance',
    tmf_agent: 'Trial Master File',
    postmarket_agent: 'Post-Market Surveillance',
    analytics_agent: 'Analytics & Reporting',
};

function extractSummaryBullets(agentName, result) {
    const bullets = [];
    if (!result || typeof result !== 'object') return ['Analysis complete'];

    switch (agentName) {
        case 'fda_extractor': {
            const f1571 = result.fda_1571 || {};
            if (f1571.drug_name) bullets.push(`Drug: ${String(f1571.drug_name).slice(0, 80)}`);
            if (f1571.indication) bullets.push(`Indication: ${String(f1571.indication).slice(0, 80)}`);
            if (f1571.study_phase) bullets.push(`Phase: ${f1571.study_phase}`);
            const v1571 = result.validation?.form_1571;
            const v1572 = result.validation?.form_1572;
            if (v1571) bullets.push(`Form 1571: ${v1571.fields_found}/${v1571.total_fields} fields (${Math.round((v1571.completeness || 0) * 100)}%)`);
            if (v1572) bullets.push(`Form 1572: ${v1572.fields_found}/${v1572.total_fields} fields (${Math.round((v1572.completeness || 0) * 100)}%)`);
            const sv = result.self_validation;
            if (sv?.overall_confidence != null) {
                const flagged = Object.values(sv.field_scores || {}).filter(f => f.verdict === 'wrong' || f.verdict === 'suspect').length;
                if (flagged > 0) bullets.push(`${flagged} field(s) flagged for review`);
            }
            break;
        }
        case 'protocol_designer': {
            const pd = result.protocol_data || result;
            const s = (pd.screening_criteria || []).length;
            const inc = (pd.inclusion_criteria || []).length;
            const exc = (pd.exclusion_criteria || []).length;
            bullets.push(`${s} screening, ${inc} inclusion, ${exc} exclusion criteria extracted`);
            if (pd.feasibility_score) bullets.push(`Feasibility score: ${(pd.feasibility_score * 100).toFixed(0)}%`);
            break;
        }
        case 'insilico_agent': {
            if (result.overall_risk) bullets.push(`Overall risk: ${result.overall_risk}`);
            const ddis = result.ddi_analysis?.interactions || [];
            if (ddis.length) bullets.push(`${ddis.length} drug-drug interaction(s) found`);
            const targets = result.molecular_targets || [];
            if (targets.length) bullets.push(`${targets.length} molecular target(s) identified`);
            break;
        }
        case 'site_selector': {
            const sites = result.sites || [];
            if (sites.length) {
                bullets.push(`${sites.length} site(s) recommended`);
            } else if (result.status === 'criteria_only' || result.status === 'awaiting_data') {
                bullets.push(result.message || 'No registered sites found — criteria-based recommendations provided');
                if (result.site_criteria?.geographic_regions) {
                    const regions = Array.isArray(result.site_criteria.geographic_regions)
                        ? result.site_criteria.geographic_regions.join(', ')
                        : String(result.site_criteria.geographic_regions).slice(0, 100);
                    bullets.push(`Regions: ${regions}`);
                }
            }
            break;
        }
        case 'patient_matcher': {
            const summary = result.summary || {};
            const patients = result.screened_patients || [];
            bullets.push(`${summary.total_screened || patients.length} patients screened`);
            if (summary.eligible) bullets.push(`${summary.eligible} eligible`);
            if (summary.potentially_eligible) bullets.push(`${summary.potentially_eligible} potentially eligible`);
            if (summary.ineligible) bullets.push(`${summary.ineligible} ineligible`);
            break;
        }
        case 'enrollment_agent': {
            const packets = result.enrollment_packets || [];
            if (packets.length) bullets.push(`${packets.length} enrollment packet(s) prepared`);
            break;
        }
        case 'safety_monitor': {
            const totalAEs = result.total_aes || result.ae_count || 0;
            bullets.push(`${totalAEs} adverse event(s) analyzed`);
            const sae = result.sae_count || 0;
            if (sae > 0) bullets.push(`${sae} serious adverse event(s)`);
            break;
        }
        case 'recruitment_agent': {
            const strategy = result.strategy || result.recruitment_strategy || {};
            if (strategy.channels?.length) bullets.push(`${strategy.channels.length} recruitment channel(s) identified`);
            if (strategy.target_enrollment) bullets.push(`Target enrollment: ${strategy.target_enrollment}`);
            if (!bullets.length) bullets.push('Recruitment strategy generated');
            break;
        }
        case 'data_quality_agent': {
            if (result.status === 'awaiting_data') {
                bullets.push(result.message || 'Awaiting patient data to begin quality review');
                if (result.required_data?.length) {
                    bullets.push(`Required: ${result.required_data.join(', ')}`);
                }
                if (result.expected_trigger) {
                    bullets.push(`Trigger: ${result.expected_trigger}`);
                }
            } else {
                const checks = result.quality_checks || result.checks || [];
                const issues = result.issues || [];
                bullets.push(`${checks.length || result.summary?.total_reviewed || 0} quality check(s) performed`);
                if (issues.length) bullets.push(`${issues.length} data issue(s) found`);
                if (result.completeness_score) bullets.push(`Data completeness: ${(result.completeness_score * 100).toFixed(0)}%`);
            }
            break;
        }
        case 'dsmb_agent': {
            if (result.recommendation) bullets.push(`Recommendation: ${String(result.recommendation).slice(0, 100)}`);
            if (result.safety_assessment) bullets.push(`Safety: ${String(result.safety_assessment).slice(0, 80)}`);
            if (!bullets.length) bullets.push('DSMB interim analysis complete');
            break;
        }
        case 'regulatory_agent': {
            const docs = result.documents || result.regulatory_documents || [];
            if (docs.length) bullets.push(`${docs.length} regulatory document(s) prepared`);
            if (result.compliance_status) bullets.push(`Compliance: ${result.compliance_status}`);
            if (!bullets.length) bullets.push('Regulatory review complete');
            break;
        }
        case 'tmf_agent': {
            const artifacts = result.artifacts || result.tmf_documents || [];
            if (artifacts.length) bullets.push(`${artifacts.length} TMF artifact(s) indexed`);
            if (result.completeness) bullets.push(`TMF completeness: ${(result.completeness * 100).toFixed(0)}%`);
            if (!bullets.length) bullets.push('Trial Master File review complete');
            break;
        }
        case 'postmarket_agent': {
            if (result.surveillance_plan) bullets.push('Post-market surveillance plan generated');
            if (result.risk_signals?.length) bullets.push(`${result.risk_signals.length} risk signal(s) identified`);
            if (!bullets.length) bullets.push('Post-market analysis complete');
            break;
        }
        case 'analytics_agent': {
            if (result.statistical_plan) bullets.push('Statistical analysis plan generated');
            if (result.power_analysis) bullets.push(`Power analysis: ${String(result.power_analysis).slice(0, 80)}`);
            if (!bullets.length) bullets.push('Trial analytics complete');
            break;
        }
        default:
            bullets.push('Analysis complete');
    }

    if (bullets.length === 0) bullets.push('Analysis complete');
    return bullets;
}

export default function ReviewModal({
    open,
    agentName,
    agentOutput,
    action,
    stopReason,
    onApprove,
    onReject,
    onReviewDetails,
    rerunning,
    isRerunComplete,
    flaggedNote,
}) {
    const [flagMode, setFlagMode] = useState(false);
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const label = AGENT_LABELS[agentName] || agentName;
    const isDefer = action === 'defer';
    const bullets = extractSummaryBullets(agentName, agentOutput);

    const handleApprove = async () => {
        setSubmitting(true);
        await onApprove(agentName);
        setSubmitting(false);
    };

    const handleFlag = async () => {
        if (!note.trim()) return;
        setSubmitting(true);
        await onReject(agentName, note);
        setSubmitting(false);
        setFlagMode(false);
        setNote('');
    };

    if (rerunning) {
        return (
            <Dialog open={open} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogContent sx={{ textAlign: 'center', py: 6 }}>
                    <AutorenewIcon sx={{
                        fontSize: 48, color: PALETTE.teal, mb: 2,
                        animation: 'spin 2s linear infinite',
                        '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
                    }} />
                    <Typography variant="h6" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1 }}>
                        Re-analyzing with your feedback...
                    </Typography>
                    <Typography variant="body2" sx={{ color: PALETTE.slate }}>
                        The AI agent is running again using your corrections. This may take a moment.
                    </Typography>
                    <LinearProgress sx={{ mt: 3, mx: 'auto', maxWidth: 300, height: 4, borderRadius: 2, '& .MuiLinearProgress-bar': { bgcolor: PALETTE.teal } }} />
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open={open} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
            <Box sx={{
                height: 4,
                bgcolor: isRerunComplete ? PALETTE.teal : isDefer ? PALETTE.warning : PALETTE.info,
            }} />
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
                {isRerunComplete
                    ? <AutorenewIcon sx={{ color: PALETTE.teal }} />
                    : isDefer
                        ? <WarningAmberIcon sx={{ color: PALETTE.warning }} />
                        : <InfoIcon sx={{ color: PALETTE.info }} />
                }
                <Box sx={{ flex: 1 }}>
                    <Typography variant="h6" fontWeight={700} sx={{ color: PALETTE.navy }}>
                        {label}
                    </Typography>
                    <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                        {isRerunComplete ? 'Rerun Complete \u2014 Review Updated Results' : 'Review Required'}
                    </Typography>
                </Box>
                {isRerunComplete ? (
                    <Chip
                        label="Updated"
                        size="small"
                        sx={{
                            bgcolor: 'rgba(13,148,136,0.1)',
                            color: PALETTE.teal,
                            fontWeight: 700,
                            fontSize: '0.7rem',
                        }}
                    />
                ) : action && (
                    <Chip
                        label={action.replace('_', ' ')}
                        size="small"
                        sx={{
                            bgcolor: isDefer ? PALETTE.warningBg : PALETTE.infoBg,
                            color: isDefer ? PALETTE.warning : PALETTE.info,
                            fontWeight: 700,
                            fontSize: '0.7rem',
                        }}
                    />
                )}
            </DialogTitle>

            <DialogContent sx={{ pt: 1 }}>
                {isRerunComplete && flaggedNote && (
                    <Alert
                        severity="info"
                        icon={<FlagIcon sx={{ fontSize: 18 }} />}
                        sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.85rem' } }}
                    >
                        <strong>Your feedback:</strong> {flaggedNote}
                    </Alert>
                )}
                {stopReason && !isRerunComplete && (
                    <Alert
                        severity={isDefer ? 'warning' : 'info'}
                        sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.85rem' } }}
                    >
                        {stopReason}
                    </Alert>
                )}
                {isRerunComplete && (
                    <Alert
                        severity="success"
                        sx={{ mb: 2, '& .MuiAlert-message': { fontSize: '0.85rem' } }}
                    >
                        The agent has re-analyzed based on your feedback. Review the updated findings below.
                    </Alert>
                )}

                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1 }}>
                    Key Findings
                </Typography>
                <Box sx={{ mb: 2 }}>
                    {bullets.map((b, i) => (
                        <Box key={i} sx={{ display: 'flex', gap: 1, py: 0.5 }}>
                            <Typography variant="body2" sx={{ color: PALETTE.teal, fontWeight: 700 }}>-</Typography>
                            <Typography variant="body2" sx={{ color: PALETTE.navy }}>{b}</Typography>
                        </Box>
                    ))}
                </Box>

                {flagMode && (
                    <>
                        <Divider sx={{ my: 1.5 }} />
                        <Typography variant="subtitle2" fontWeight={600} sx={{ color: PALETTE.navy, mb: 1 }}>
                            Describe what needs correction
                        </Typography>
                        <TextField
                            fullWidth multiline rows={3} size="small"
                            placeholder="E.g., 'Missing exclusion criteria for cardiac conditions' or 'Drug name is incorrect'"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            sx={{ mb: 1 }}
                        />
                    </>
                )}
            </DialogContent>

            <DialogActions sx={{ px: 3, pb: 2.5, gap: 1, flexWrap: 'wrap' }}>
                {flagMode ? (
                    <>
                        <Button
                            onClick={() => { setFlagMode(false); setNote(''); }}
                            sx={{ textTransform: 'none', color: PALETTE.slate }}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="contained"
                            onClick={handleFlag}
                            disabled={!note.trim() || submitting}
                            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <FlagIcon />}
                            sx={{
                                bgcolor: PALETTE.warning,
                                '&:hover': { bgcolor: '#B45309' },
                                textTransform: 'none',
                                fontWeight: 600,
                            }}
                        >
                            Submit Feedback & Re-analyze
                        </Button>
                    </>
                ) : (
                    <>
                        <Button
                            variant="outlined"
                            startIcon={<FlagIcon />}
                            onClick={() => setFlagMode(true)}
                            sx={{
                                borderColor: PALETTE.warning,
                                color: PALETTE.warning,
                                textTransform: 'none',
                                fontWeight: 600,
                                '&:hover': { borderColor: '#B45309', bgcolor: PALETTE.warningBg },
                            }}
                        >
                            {isRerunComplete ? 'Flag Again' : 'Flag Issue'}
                        </Button>
                        <Button
                            variant="outlined"
                            startIcon={<VisibilityIcon />}
                            onClick={onReviewDetails}
                            sx={{
                                borderColor: PALETTE.border,
                                color: PALETTE.navy,
                                textTransform: 'none',
                                fontWeight: 600,
                                '&:hover': { bgcolor: PALETTE.bgAlt },
                            }}
                        >
                            Review Full Details
                        </Button>
                        <Button
                            variant="contained"
                            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <ThumbUpIcon />}
                            onClick={handleApprove}
                            disabled={submitting}
                            sx={{
                                bgcolor: PALETTE.success,
                                '&:hover': { bgcolor: '#047857' },
                                textTransform: 'none',
                                fontWeight: 600,
                            }}
                        >
                            Approve & Continue
                        </Button>
                    </>
                )}
            </DialogActions>
        </Dialog>
    );
}
