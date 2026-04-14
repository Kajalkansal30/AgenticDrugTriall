import React, { useState, useEffect } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import {
    Box, Typography, Paper, Grid, Chip, Alert, Button, IconButton, Tooltip,
    LinearProgress, Collapse, CircularProgress, TextField,
} from '@mui/material';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import DownloadIcon from '@mui/icons-material/Download';
import VisibilityIcon from '@mui/icons-material/Visibility';
import LockIcon from '@mui/icons-material/Lock';
import ShieldIcon from '@mui/icons-material/Shield';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ListAltIcon from '@mui/icons-material/ListAlt';
import SaveIcon from '@mui/icons-material/Save';
import EditIcon from '@mui/icons-material/Edit';
import axios from 'axios';
import { API_BASE_URL, API } from '../../config/api';
import PALETTE from '../../constants/colors';
import useTrialPolling from '../../hooks/useTrialPolling';
import useUserFeedback from '../../hooks/useUserFeedback';
import useAutoAdvance from '../../hooks/useAutoAdvance';
import ReviewModal from '../../components/ReviewModal';
import AgentReviewBar from '../../components/AgentReviewBar';
import AgentAuditBanner from '../../components/AgentAuditBanner';

const FDA_1571_KEYS = [
    'drug_name', 'dosage_form', 'route_of_administration', 'indication',
    'study_phase', 'protocol_title', 'protocol_number', 'sponsor_name',
    'sponsor_address', 'sponsor_city', 'sponsor_state', 'sponsor_zipcode',
    'sponsor_country', 'sponsor_fax', 'contact_person', 'contact_phone',
    'contact_email', 'monitor_name', 'safety_officer', 'submission_type',
    'serial_number', 'ind_number', 'signed_by',
];
const FDA_1572_KEYS = [
    'investigator_name', 'investigator_address', 'investigator_city',
    'investigator_state', 'investigator_zip', 'investigator_country',
    'investigator_phone', 'investigator_email', 'irb_name', 'irb_address',
    'irb_city', 'irb_state', 'irb_zip', 'irb_country',
    'research_facility', 'research_facility_address', 'clinical_lab',
    'clinical_lab_address', 'study_sites', 'sub_investigators',
    'clinical_laboratories',
];

function fieldLabel(key) {
    return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function UserFDAPage() {
    const { trialId } = useParams();
    const user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}');

    const { completedAgents, pendingGates, fdaForms, agentOutputs, loading, getAgentOutput, pipelineState } = useTrialPolling(trialId);
    const { feedbackSent, handleApprove, handleReject, rerunning, gatesHistory, flaggedNotes } = useUserFeedback(trialId, pendingGates, completedAgents);
    const phase = pipelineState?.phase || 'PHASE_I';
    const autoAdvance = useAutoAdvance(trialId, 'fda_extractor', completedAgents, pendingGates, feedbackSent, agentOutputs, phase);

    const [selectedPdf, setSelectedPdf] = useState(null);
    const [signature, setSignature] = useState(null);
    const [signError, setSignError] = useState('');
    const [correctionExpanded, setCorrectionExpanded] = useState(false);
    const [fieldsExpanded, setFieldsExpanded] = useState(false);
    const [extractedFields, setExtractedFields] = useState(null);
    const [modalDismissed, setModalDismissed] = useState(false);
    const location = useLocation();
    useEffect(() => { setModalDismissed(false); }, [location.state]);
    const [pdfLoading, setPdfLoading] = useState(false);
    const [pdfKey, setPdfKey] = useState(0);
    const [editMode, setEditMode] = useState(false);
    const [editedFields, setEditedFields] = useState({});
    const [saving, setSaving] = useState(false);
    const [saveSuccess, setSaveSuccess] = useState('');
    const [saveError, setSaveError] = useState('');

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const handleFieldChange = (key, value) => {
        setEditedFields(prev => ({ ...prev, [key]: value }));
    };

    const handleSaveFields = async (formType) => {
        setSaving(true);
        setSaveError('');
        setSaveSuccess('');
        const fieldsToSave = {};
        const keysForForm = formType === '1571' ? FDA_1571_KEYS : FDA_1572_KEYS;
        keysForForm.forEach(key => {
            if (key in editedFields) fieldsToSave[key] = editedFields[key];
        });
        if (Object.keys(fieldsToSave).length === 0) {
            setSaving(false);
            setSaveError('No changes to save');
            return;
        }
        try {
            await axios.put(`${API_BASE_URL}${API.fdaFields(trialId)}`, {
                form_type: formType,
                fields: fieldsToSave,
            }, { headers });
            setExtractedFields(prev => ({ ...prev, ...fieldsToSave }));
            setSaveSuccess(`Form ${formType} fields saved successfully`);
            setPdfKey(k => k + 1);
            setPdfLoading(true);
            const saved = { ...editedFields };
            keysForForm.forEach(key => delete saved[key]);
            setEditedFields(saved);
        } catch (err) {
            setSaveError(err.response?.data?.detail || err.response?.data?.error || 'Failed to save fields');
        }
        setSaving(false);
    };

    useEffect(() => {
        if (!trialId) return;
        axios.get(`${API_BASE_URL}${API.fdaSignature(trialId)}`, { headers })
            .then((r) => { if (r.data?.signed || r.data?.status === 'signed') setSignature(r.data); })
            .catch(() => {});
        axios.get(`${API_BASE_URL}${API.fdaFields(trialId)}`, { headers })
            .then((r) => { if (r.data && typeof r.data === 'object') setExtractedFields(r.data); })
            .catch(() => {});
    }, [trialId]);

    useEffect(() => {
        if (fdaForms.length > 0 && !selectedPdf) { setPdfLoading(true); setSelectedPdf(fdaForms[0].filename); }
    }, [fdaForms]);

    const isComplete = completedAgents.includes('fda_extractor');
    const result = getAgentOutput('fda_extractor');
    const isLocked = !!signature;
    const fdaValidation = result.validation ? result : (result.self_validation ? result : null);

    const previewUrl = (filename) => `${API_BASE_URL}${API.fdaPreview(encodeURIComponent(filename))}`;
    const downloadUrl = (filename) => `${API_BASE_URL}${API.fdaDownload(encodeURIComponent(filename))}`;


    const handleSign = async () => {
        setSignError('');
        try {
            await axios.post(`${API_BASE_URL}${API.fdaSign(trialId)}`, {
                signer_name: user.fullName || user.username,
                signer_role: user.role || 'CRA',
                attestation_agreed: true,
            }, { headers });
            setSignature({ signed: true, signer_name: user.fullName || user.username });
        } catch (err) {
            setSignError(err.response?.data?.error || err.response?.data?.detail || 'Failed to sign. Please try again.');
        }
    };

    if (loading && !isComplete) {
        return (
            <Box sx={{ textAlign: 'center', py: 8 }}>
                <CircularProgress sx={{ color: PALETTE.teal }} />
                <Typography variant="body2" sx={{ mt: 2, color: PALETTE.slate }}>Loading FDA forms...</Typography>
            </Box>
        );
    }

    if (!isComplete) {
        return (
            <Box sx={{ textAlign: 'center', py: 8 }}>
                <CircularProgress sx={{ color: PALETTE.teal }} />
                <Typography variant="h6" fontWeight={600} sx={{ mt: 2, color: PALETTE.navy }}>
                    FDA Form Extraction in Progress
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: PALETTE.slate }}>
                    The AI agent is extracting fields from your protocol PDF...
                </Typography>
            </Box>
        );
    }

    return (
        <Box>
            <ReviewModal
                open={autoAdvance.shouldShowModal && !modalDismissed}
                agentName="fda_extractor"
                agentOutput={result}
                action={autoAdvance.action}
                stopReason={autoAdvance.stopReason}
                onApprove={handleApprove}
                onReject={handleReject}
                onReviewDetails={() => setModalDismissed(true)}
                rerunning={rerunning.fda_extractor}
                isRerunComplete={autoAdvance.isRerunComplete}
                flaggedNote={flaggedNotes.fda_extractor}
            />
            <AgentReviewBar
                agentName="fda_extractor"
                isComplete={isComplete}
                feedbackSent={feedbackSent.fda_extractor}
                onApprove={handleApprove}
                onReject={handleReject}
                rerunning={rerunning.fda_extractor}
                onOpenModal={() => setModalDismissed(false)}
                flaggedNote={flaggedNotes.fda_extractor}
                rerunCount={pipelineState?.rerun_counts?.fda_extractor || 0}
            />
            <AgentAuditBanner
                agentName="fda_extractor"
                rerunCount={pipelineState?.rerun_counts?.fda_extractor || 0}
                feedbackLog={pipelineState?.feedback_log || []}
                gatesHistory={gatesHistory}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                <Typography variant="h5" fontWeight={700} sx={{ color: PALETTE.navy }}>
                    FDA Forms
                </Typography>
                {isLocked && (
                    <Chip icon={<LockIcon sx={{ fontSize: 14 }} />} label={`Signed by ${signature.signer_name}`}
                        sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700, fontSize: '0.75rem' }} />
                )}
            </Box>
            <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 3 }}>
                Agent-filled FDA 1571 &amp; 1572 forms — {isLocked ? 'locked after e-signature' : 'review the embedded PDF, then e-sign'}
            </Typography>

            <Grid container spacing={3}>
                {/* Left: Form list + fields + quality + sign */}
                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 2.5 }}>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>
                            Filled Forms ({fdaForms.length})
                        </Typography>
                        {fdaForms.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">
                                No filled forms yet. The agent is still processing.
                            </Typography>
                        ) : (
                            fdaForms.map((form) => (
                                <Box key={form.filename} sx={{
                                    p: 1.5, mb: 1, borderRadius: 1.5,
                                    border: `1px solid ${selectedPdf === form.filename ? PALETTE.teal : PALETTE.borderLight}`,
                                    bgcolor: selectedPdf === form.filename ? 'rgba(13,148,136,0.05)' : 'transparent',
                                    cursor: 'pointer', transition: 'all 0.15s',
                                    '&:hover': { borderColor: PALETTE.teal },
                                }} onClick={() => { setPdfLoading(true); setSelectedPdf(form.filename); setPdfKey((k) => k + 1); }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <PictureAsPdfIcon sx={{ color: form.form_type === '1571' ? PALETTE.error : '#1565C0', fontSize: 20 }} />
                                        <Box sx={{ flex: 1 }}>
                                            <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8125rem' }}>
                                                FDA {form.form_type}
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary">
                                                {new Date(form.created_at).toLocaleDateString()} · {(form.size / 1024).toFixed(0)} KB
                                            </Typography>
                                        </Box>
                                        <Tooltip title="Download">
                                            <IconButton size="small" onClick={(e) => { e.stopPropagation(); window.open(downloadUrl(form.filename), '_blank'); }}>
                                                <DownloadIcon sx={{ fontSize: 16 }} />
                                            </IconButton>
                                        </Tooltip>
                                    </Box>
                                </Box>
                            ))
                        )}
                    </Paper>

                    {extractedFields && Object.keys(extractedFields).length > 0 && (
                        <Paper sx={{ p: 2.5, mt: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: fieldsExpanded ? 1.5 : 0 }}>
                                <Box onClick={() => setFieldsExpanded(!fieldsExpanded)}
                                    sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', flex: 1 }}>
                                    <ListAltIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                    <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
                                        Extracted Fields ({Object.values(extractedFields).filter(v => v && v !== 'None' && String(v) !== 'null').length} filled)
                                    </Typography>
                                    {fieldsExpanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                                </Box>
                                {fieldsExpanded && !isLocked && (
                                    <Tooltip title={editMode ? 'Switch to view mode' : 'Edit fields'}>
                                        <IconButton size="small" onClick={() => setEditMode(!editMode)}
                                            sx={{ color: editMode ? PALETTE.teal : PALETTE.slate }}>
                                            <EditIcon sx={{ fontSize: 16 }} />
                                        </IconButton>
                                    </Tooltip>
                                )}
                            </Box>
                            {saveSuccess && <Alert severity="success" sx={{ mb: 1, py: 0 }} onClose={() => setSaveSuccess('')}>{saveSuccess}</Alert>}
                            {saveError && <Alert severity="error" sx={{ mb: 1, py: 0 }} onClose={() => setSaveError('')}>{saveError}</Alert>}
                            <Collapse in={fieldsExpanded}>
                                {[
                                    { label: 'Form 1571', keys: FDA_1571_KEYS, formType: '1571' },
                                    { label: 'Form 1572', keys: FDA_1572_KEYS, formType: '1572' },
                                ].map(group => {
                                    const groupFields = group.keys.filter(k => k in extractedFields);
                                    if (groupFields.length === 0) return null;
                                    const selfVal = fdaValidation?.self_validation?.field_scores || {};
                                    const formPrefix = group.formType;
                                    const hasEdits = group.keys.some(k => k in editedFields);
                                    return (
                                        <Box key={group.label} sx={{ mb: 1.5 }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                                                <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slateMuted, letterSpacing: 0.5 }}>
                                                    {group.label}
                                                </Typography>
                                                {editMode && hasEdits && (
                                                    <Button size="small" variant="contained" startIcon={saving ? <CircularProgress size={12} color="inherit" /> : <SaveIcon />}
                                                        onClick={() => handleSaveFields(group.formType)} disabled={saving}
                                                        sx={{ fontSize: '0.65rem', py: 0.25, px: 1, bgcolor: PALETTE.teal, '&:hover': { bgcolor: PALETTE.tealLight }, textTransform: 'none', fontWeight: 600 }}>
                                                        Save {group.label}
                                                    </Button>
                                                )}
                                            </Box>
                                            {groupFields.map(key => {
                                                const val = key in editedFields ? editedFields[key] : extractedFields[key];
                                                const origVal = extractedFields[key];
                                                const hasFill = origVal && origVal !== 'None' && String(origVal) !== 'null';
                                                const displayVal = hasFill
                                                    ? (Array.isArray(origVal) ? origVal.join(', ') : String(origVal))
                                                    : '';
                                                const scoreKey = `${formPrefix}.${key}`;
                                                const fieldScore = selfVal[scoreKey];
                                                const isWrong = fieldScore?.verdict === 'wrong';
                                                const isSuspect = fieldScore?.verdict === 'suspect';
                                                return (
                                                    <Box key={key} sx={{
                                                        py: 0.5, px: 0.75, mb: 0.25, borderRadius: 0.5,
                                                        borderLeft: `2px solid ${isWrong ? PALETTE.error : isSuspect ? PALETTE.warning : hasFill ? PALETTE.success : PALETTE.borderLight}`,
                                                        bgcolor: isWrong ? 'rgba(239,68,68,0.04)' : isSuspect ? 'rgba(245,158,11,0.04)' : 'transparent',
                                                    }}>
                                                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
                                                            <Typography variant="caption" fontWeight={600} sx={{ color: PALETTE.slate, minWidth: 80, fontSize: '0.65rem' }}>
                                                                {fieldLabel(key)}
                                                            </Typography>
                                                            {(isWrong || isSuspect) && (
                                                                <Tooltip title={fieldScore?.reason || (isWrong ? 'Flagged as wrong' : 'Flagged as suspect')} arrow>
                                                                    <WarningAmberIcon sx={{ fontSize: 11, color: isWrong ? PALETTE.error : PALETTE.warning, mt: 0.2 }} />
                                                                </Tooltip>
                                                            )}
                                                        </Box>
                                                        {editMode && !isLocked ? (
                                                            <TextField
                                                                size="small" fullWidth variant="outlined"
                                                                value={key in editedFields ? editedFields[key] : (displayVal || '')}
                                                                onChange={(e) => handleFieldChange(key, e.target.value)}
                                                                placeholder="Enter value"
                                                                sx={{ mt: 0.25, '& .MuiInputBase-input': { fontSize: '0.7rem', py: 0.5, px: 0.75 } }}
                                                            />
                                                        ) : (
                                                            <Typography variant="caption" sx={{
                                                                color: hasFill ? PALETTE.navy : PALETTE.slateMuted,
                                                                fontStyle: hasFill ? 'normal' : 'italic',
                                                                fontSize: '0.7rem', wordBreak: 'break-word',
                                                            }}>
                                                                {displayVal ? (displayVal.length > 120 ? displayVal.slice(0, 120) + '...' : displayVal) : 'Not found in document'}
                                                            </Typography>
                                                        )}
                                                    </Box>
                                                );
                                            })}
                                        </Box>
                                    );
                                })}
                            </Collapse>
                        </Paper>
                    )}

                    {fdaValidation && (
                        <Paper sx={{ p: 2.5, mt: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <AutoFixHighIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                Extraction Quality
                            </Typography>
                            {[
                                { label: 'Form 1571', data: fdaValidation.validation?.form_1571 },
                                { label: 'Form 1572', data: fdaValidation.validation?.form_1572 },
                            ].filter(f => f.data).map(form => (
                                <Box key={form.label} sx={{ mb: 1.5 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                                        <Typography variant="caption" fontWeight={700}>{form.label}</Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            {form.data.fields_found}/{form.data.total_fields}
                                        </Typography>
                                    </Box>
                                    <LinearProgress
                                        variant="determinate"
                                        value={Math.round((form.data.completeness || 0) * 100)}
                                        sx={{ height: 6, borderRadius: 3, mb: 0.5, bgcolor: 'rgba(0,0,0,0.06)',
                                            '& .MuiLinearProgress-bar': {
                                                bgcolor: form.data.completeness > 0.7 ? PALETTE.success : form.data.completeness > 0.4 ? PALETTE.warning : PALETTE.error,
                                                borderRadius: 3,
                                            } }}
                                    />
                                </Box>
                            ))}
                            {(() => {
                                const sv = fdaValidation.self_validation || {};
                                const flaggedCount = (sv.flagged_fields || []).length
                                    || Object.values(sv.field_scores || {}).filter(f => f.verdict === 'wrong' || f.verdict === 'suspect').length;
                                return flaggedCount > 0 ? (
                                    <Chip
                                        icon={<WarningAmberIcon sx={{ fontSize: 12 }} />}
                                        label={`${flaggedCount} field(s) need review`}
                                        size="small"
                                        sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700,
                                            bgcolor: PALETTE.warningBg, color: PALETTE.warning }}
                                    />
                                ) : null;
                            })()}
                            {(fdaValidation.correction_log?.length || 0) > 0 && (
                                <Box sx={{ mt: 1.5 }}>
                                    <Box onClick={() => setCorrectionExpanded(!correctionExpanded)}
                                        sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer' }}>
                                        <AutoFixHighIcon sx={{ fontSize: 12, color: PALETTE.info }} />
                                        <Typography variant="caption" fontWeight={700} color={PALETTE.info}>
                                            {fdaValidation.correction_log.length} Auto-corrected
                                        </Typography>
                                        {correctionExpanded ? <ExpandLessIcon sx={{ fontSize: 14 }} /> : <ExpandMoreIcon sx={{ fontSize: 14 }} />}
                                    </Box>
                                    <Collapse in={correctionExpanded}>
                                        <Box sx={{ mt: 0.5 }}>
                                            {fdaValidation.correction_log.map((c, i) => (
                                                <Box key={i} sx={{ p: 0.75, mb: 0.5, borderRadius: 1, bgcolor: 'rgba(0,0,0,0.02)', borderLeft: `2px solid ${PALETTE.info}` }}>
                                                    <Typography variant="caption" fontWeight={700}>{c.field}</Typography>
                                                    <Typography variant="caption" display="block" color="text.secondary" sx={{ fontSize: '0.65rem' }}>
                                                        &quot;{c.old_value || 'empty'}&quot; &rarr; &quot;{c.new_value || 'cleared'}&quot;
                                                    </Typography>
                                                </Box>
                                            ))}
                                        </Box>
                                    </Collapse>
                                </Box>
                            )}
                        </Paper>
                    )}

                    {/* E-Sign section */}
                    <Paper sx={{ p: 2.5, mt: 2 }}>
                        {signError && <Alert severity="error" sx={{ mb: 2 }}>{signError}</Alert>}
                        {!isLocked ? (
                            <>
                                <Typography variant="body2" sx={{ color: PALETTE.slate, mb: 2, fontSize: '0.8rem' }}>
                                    Review the embedded forms, then e-sign to lock them.
                                </Typography>
                                <Button variant="contained" fullWidth startIcon={<ShieldIcon />} onClick={handleSign}
                                    sx={{ bgcolor: PALETTE.navy, '&:hover': { bgcolor: PALETTE.navyLight }, textTransform: 'none', fontWeight: 600, borderRadius: 2 }}>
                                    E-Sign FDA Forms (21 CFR Part 11)
                                </Button>
                            </>
                        ) : (
                            <Alert severity="success" icon={<LockIcon />}>
                                Signed by {signature.signer_name} — forms are locked.
                            </Alert>
                        )}
                    </Paper>
                </Grid>

                {/* Right: Embedded PDF */}
                <Grid item xs={12} md={8}>
                    <Paper sx={{ p: 0, height: 'calc(100vh - 200px)', display: 'flex', flexDirection: 'column' }}>
                        {selectedPdf ? (
                            <>
                                <Box sx={{ px: 2.5, py: 1.5, display: 'flex', alignItems: 'center', gap: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                    <VisibilityIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                    <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1, fontSize: '0.75rem' }} noWrap>
                                        {selectedPdf}
                                    </Typography>
                                    {isLocked && (
                                        <Chip icon={<CheckCircleOutlineIcon sx={{ fontSize: 12 }} />} label="Signed" size="small"
                                            sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontSize: '0.65rem', fontWeight: 700, height: 20 }} />
                                    )}
                                    <Tooltip title="Download PDF">
                                        <IconButton size="small" onClick={() => window.open(downloadUrl(selectedPdf), '_blank')}>
                                            <DownloadIcon sx={{ fontSize: 16 }} />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                                <Box sx={{ flex: 1, position: 'relative' }}>
                                    {pdfLoading && (
                                        <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', bgcolor: '#fff', zIndex: 1 }}>
                                            <CircularProgress sx={{ color: PALETTE.teal, mb: 2 }} />
                                            <Typography variant="body2" color="text.secondary">Loading PDF...</Typography>
                                        </Box>
                                    )}
                                    <iframe
                                        key={`${selectedPdf}-${pdfKey}`}
                                        src={`${previewUrl(selectedPdf)}#toolbar=1&navpanes=0`}
                                        width="100%"
                                        height="100%"
                                        style={{ border: 'none' }}
                                        title="FDA Form Preview"
                                        onLoad={() => setPdfLoading(false)}
                                    />
                                </Box>
                            </>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', flexDirection: 'column' }}>
                                <PictureAsPdfIcon sx={{ fontSize: 64, color: PALETTE.borderLight, mb: 2 }} />
                                <Typography variant="h6" color="text.secondary" fontWeight={600}>Select a Form to Preview</Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: 380, textAlign: 'center' }}>
                                    Agent-filled FDA forms appear on the left. Click one to preview it here.
                                </Typography>
                            </Box>
                        )}
                    </Paper>
                </Grid>
            </Grid>
        </Box>
    );
}
