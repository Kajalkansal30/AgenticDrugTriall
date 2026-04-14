import React, { useState, useEffect } from 'react';
import { Box, Paper, Typography, Grid, Chip, Alert, CircularProgress, Button, IconButton, Tooltip, Select, MenuItem, FormControl, InputLabel, LinearProgress, Collapse } from '@mui/material';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import VisibilityIcon from '@mui/icons-material/Visibility';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DescriptionIcon from '@mui/icons-material/Description';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import WarningIcon from '@mui/icons-material/Warning';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ListAltIcon from '@mui/icons-material/ListAlt';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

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

export default function FDAFormsPage() {
    const [filledForms, setFilledForms] = useState([]);
    const [selectedPdf, setSelectedPdf] = useState(null);
    const [loading, setLoading] = useState(true);
    const [trials, setTrials] = useState([]);
    const [selectedTrialId, setSelectedTrialId] = useState('');
    const [fdaValidation, setFdaValidation] = useState(null);
    const [correctionExpanded, setCorrectionExpanded] = useState(false);
    const [fieldsExpanded, setFieldsExpanded] = useState(false);
    const [extractedFields, setExtractedFields] = useState(null);

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    useEffect(() => {
        axios.get(`${API_BASE_URL}${API.trials}`, { headers })
            .then((r) => {
                const list = r.data.trials || [];
                setTrials(list);
                if (list.length > 0) {
                    const completed = list.find(t => t.pipeline_status === 'complete');
                    setSelectedTrialId((completed || list[0]).trial_id);
                }
            })
            .catch(() => {});
    }, []);

    const fetchData = async (trialId) => {
        setLoading(true);
        try {
            const params = trialId ? { trial_id: trialId } : {};
            const filledRes = await axios.get(`${API_BASE_URL}${API.fdaFilled}`, { headers, params });
            setFilledForms(filledRes.data.forms || []);

            if (trialId) {
                try {
                    const stateRes = await axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers });
                    const fdaOut = stateRes.data?.agent_outputs?.fda_extractor?.result || stateRes.data?.agent_outputs?.fda_extractor || {};
                    const fdaD = fdaOut?.result || fdaOut || {};
                    if (fdaD.validation || fdaD.self_validation) {
                        setFdaValidation(fdaD);
                    } else {
                        setFdaValidation(null);
                    }
                } catch { setFdaValidation(null); }
                try {
                    const fieldsRes = await axios.get(`${API_BASE_URL}${API.fdaFields(trialId)}`, { headers });
                    if (fieldsRes.data && typeof fieldsRes.data === 'object') setExtractedFields(fieldsRes.data);
                    else setExtractedFields(null);
                } catch { setExtractedFields(null); }
            } else {
                setFdaValidation(null);
                setExtractedFields(null);
            }
        } catch (e) {
            console.error('Failed to load FDA data', e);
        }
        setLoading(false);
    };

    useEffect(() => { if (selectedTrialId) fetchData(selectedTrialId); else fetchData(); }, [selectedTrialId]);

    const previewUrl = (filename) => `${API_BASE_URL}${API.fdaPreview(filename)}`;
    const downloadUrl = (filename) => `${API_BASE_URL}${API.fdaDownload(filename)}`;

    return (
        <PageShell
            title="FDA Forms"
            subtitle="Agent-filled FDA 1571 & 1572 forms — read-only view"
            actions={
                <Box sx={{ display: 'flex', gap: 1 }}>
                    <Tooltip title="Refresh"><IconButton onClick={() => fetchData(selectedTrialId)} size="small"><RefreshIcon /></IconButton></Tooltip>
                    <Chip icon={<SmartToyIcon sx={{ fontSize: 14 }} />} label="Auto-filled by Agent" size="small"
                        sx={{ bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 600 }} />
                </Box>
            }
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2, minWidth: 320 }}>
                    <InputLabel>Filter by Trial</InputLabel>
                    <Select
                        value={selectedTrialId}
                        label="Filter by Trial"
                        onChange={(e) => { setSelectedTrialId(e.target.value); setSelectedPdf(null); }}
                    >
                        {trials.map((t) => (
                            <MenuItem key={t.id} value={t.trial_id}>
                                {t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            <Grid container spacing={3}>
                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 2.5 }}>
                        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>
                            Filled Forms ({filledForms.length})
                        </Typography>

                        {loading && <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress size={24} /></Box>}

                        {!loading && (
                            <>
                                {filledForms.length === 0 ? (
                                    <Box sx={{ textAlign: 'center', py: 4 }}>
                                        <DescriptionIcon sx={{ fontSize: 40, color: PALETTE.slateMuted, mb: 1 }} />
                                        <Typography variant="body2" color="text.secondary">
                                            No agent-filled forms yet. Upload a protocol PDF via the Pipeline page to trigger automatic form filling.
                                        </Typography>
                                    </Box>
                                ) : (
                                    filledForms.map((form) => (
                                        <Box key={form.filename} sx={{
                                            p: 1.5, mb: 1, borderRadius: 1.5,
                                            border: `1px solid ${selectedPdf === form.filename ? PALETTE.teal : PALETTE.borderLight}`,
                                            bgcolor: selectedPdf === form.filename ? 'rgba(13,148,136,0.05)' : 'transparent',
                                            cursor: 'pointer', transition: 'all 0.15s',
                                            '&:hover': { borderColor: PALETTE.teal },
                                        }} onClick={() => setSelectedPdf(form.filename)}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <PictureAsPdfIcon sx={{ color: form.form_type === '1571' ? '#D32F2F' : '#1565C0', fontSize: 20 }} />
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
                            </>
                        )}
                    </Paper>

                    <Paper sx={{ p: 2.5, mt: 2 }}>
                        <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
                            <ExplainableLabel term="FDA 1571">Form 1571</ExplainableLabel>
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                            Investigational New Drug Application (IND) cover form — identifies sponsor, drug, phase, and IND contents.
                        </Typography>
                        <Typography variant="subtitle2" fontWeight={700} mb={1.5} mt={2}>
                            <ExplainableLabel term="FDA 1572">Form 1572</ExplainableLabel>
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            Statement of Investigator — identifies the investigator, facilities, IRB, and clinical protocol details.
                        </Typography>
                    </Paper>

                    {extractedFields && Object.keys(extractedFields).length > 0 && (
                        <Paper sx={{ p: 2.5, mt: 2 }}>
                            <Box onClick={() => setFieldsExpanded(!fieldsExpanded)}
                                sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', mb: fieldsExpanded ? 1.5 : 0 }}>
                                <ListAltIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
                                    Extracted Fields ({Object.values(extractedFields).filter(v => v && v !== 'None' && String(v) !== 'null').length} filled)
                                </Typography>
                                {fieldsExpanded ? <ExpandLessIcon sx={{ fontSize: 16 }} /> : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                            </Box>
                            <Collapse in={fieldsExpanded}>
                                {[
                                    { label: 'Form 1571', keys: FDA_1571_KEYS },
                                    { label: 'Form 1572', keys: FDA_1572_KEYS },
                                ].map(group => {
                                    const groupFields = group.keys.filter(k => k in extractedFields);
                                    if (groupFields.length === 0) return null;
                                    const selfVal = fdaValidation?.self_validation?.field_scores || {};
                                    const formPrefix = group.label === 'Form 1571' ? '1571' : '1572';
                                    return (
                                        <Box key={group.label} sx={{ mb: 1.5 }}>
                                            <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slateMuted, letterSpacing: 0.5, display: 'block', mb: 0.5 }}>
                                                {group.label}
                                            </Typography>
                                            {groupFields.map(key => {
                                                const val = extractedFields[key];
                                                const hasFill = val && val !== 'None' && String(val) !== 'null';
                                                const displayVal = hasFill
                                                    ? (Array.isArray(val) ? val.join(', ') : String(val))
                                                    : null;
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
                                                        <Typography variant="caption" sx={{
                                                            color: hasFill ? PALETTE.navy : PALETTE.slateMuted,
                                                            fontStyle: hasFill ? 'normal' : 'italic',
                                                            fontSize: '0.7rem', wordBreak: 'break-word',
                                                        }}>
                                                            {displayVal ? (displayVal.length > 120 ? displayVal.slice(0, 120) + '...' : displayVal) : 'Not found in document'}
                                                        </Typography>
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
                                        sx={{ height: 6, borderRadius: 3, mb: 0.5,
                                            bgcolor: 'rgba(0,0,0,0.06)',
                                            '& .MuiLinearProgress-bar': {
                                                bgcolor: form.data.completeness > 0.7 ? PALETTE.success : form.data.completeness > 0.4 ? PALETTE.warning : PALETTE.error,
                                                borderRadius: 3,
                                            },
                                        }}
                                    />
                                    <Typography variant="caption" color="text.secondary">
                                        {Math.round((form.data.completeness || 0) * 100)}% complete
                                    </Typography>
                                </Box>
                            ))}

                            {fdaValidation.self_validation?.overall_confidence != null && (
                                <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
                                    <Chip
                                        icon={<SmartToyIcon sx={{ fontSize: 12 }} />}
                                        label={`AI Confidence: ${(fdaValidation.self_validation.overall_confidence * 100).toFixed(0)}%`}
                                        size="small"
                                        sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700,
                                            bgcolor: fdaValidation.self_validation.overall_confidence > 0.8 ? PALETTE.successBg : PALETTE.warningBg,
                                            color: fdaValidation.self_validation.overall_confidence > 0.8 ? PALETTE.success : PALETTE.warning }}
                                    />
                                    {(fdaValidation.self_validation.flagged_fields?.length || 0) > 0 && (
                                        <Chip
                                            icon={<WarningIcon sx={{ fontSize: 10 }} />}
                                            label={`${fdaValidation.self_validation.flagged_fields.length} flagged`}
                                            size="small"
                                            sx={{ height: 20, fontSize: '0.6rem', fontWeight: 600, bgcolor: PALETTE.warningBg, color: PALETTE.warning }}
                                        />
                                    )}
                                </Box>
                            )}

                            {(fdaValidation.correction_log?.length || 0) > 0 && (
                                <Box sx={{ mt: 1.5 }}>
                                    <Box onClick={() => setCorrectionExpanded(!correctionExpanded)}
                                        sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', '&:hover': { opacity: 0.8 } }}>
                                        <AutoFixHighIcon sx={{ fontSize: 12, color: PALETTE.info }} />
                                        <Typography variant="caption" fontWeight={700} color={PALETTE.info}>
                                            {fdaValidation.correction_log.length} Auto-corrected Field(s)
                                        </Typography>
                                        {correctionExpanded ? <ExpandLessIcon sx={{ fontSize: 14 }} /> : <ExpandMoreIcon sx={{ fontSize: 14 }} />}
                                    </Box>
                                    <Collapse in={correctionExpanded}>
                                        <Box sx={{ mt: 0.5 }}>
                                            {fdaValidation.correction_log.map((c, i) => (
                                                <Box key={i} sx={{ p: 0.75, mb: 0.5, borderRadius: 1, bgcolor: 'rgba(0,0,0,0.02)', borderLeft: `2px solid ${PALETTE.info}` }}>
                                                    <Typography variant="caption" fontWeight={700}>{c.field}</Typography>
                                                    <Typography variant="caption" display="block" color="text.secondary" sx={{ fontSize: '0.65rem' }}>
                                                        &quot;{c.old_value || 'empty'}&quot; → &quot;{c.new_value || 'cleared'}&quot;
                                                    </Typography>
                                                </Box>
                                            ))}
                                        </Box>
                                    </Collapse>
                                </Box>
                            )}
                        </Paper>
                    )}
                </Grid>

                <Grid item xs={12} md={8}>
                    <Paper sx={{ p: 0, height: 'calc(100vh - 200px)', display: 'flex', flexDirection: 'column' }}>
                        {selectedPdf ? (
                            <>
                                <Box sx={{ px: 2.5, py: 1.5, display: 'flex', alignItems: 'center', gap: 1, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                    <VisibilityIcon sx={{ fontSize: 16, color: PALETTE.teal }} />
                                    <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
                                        {selectedPdf}
                                    </Typography>
                                    <Chip icon={<CheckCircleOutlineIcon sx={{ fontSize: 12 }} />} label="Read-only" size="small"
                                        sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontSize: '0.65rem', fontWeight: 700, height: 20 }} />
                                    <Tooltip title="Download PDF">
                                        <IconButton size="small" onClick={() => window.open(downloadUrl(selectedPdf), '_blank')}>
                                            <DownloadIcon sx={{ fontSize: 16 }} />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                                <Box sx={{ flex: 1 }}>
                                    <iframe
                                        src={`${previewUrl(selectedPdf)}#toolbar=1&navpanes=0`}
                                        width="100%"
                                        height="100%"
                                        style={{ border: 'none' }}
                                        title="FDA Form Preview"
                                    />
                                </Box>
                            </>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', flexDirection: 'column' }}>
                                <PictureAsPdfIcon sx={{ fontSize: 64, color: PALETTE.borderLight, mb: 2 }} />
                                <Typography variant="h6" color="text.secondary" fontWeight={600}>
                                    Select a Form to Preview
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: 380, textAlign: 'center' }}>
                                    Agent-filled FDA forms appear on the left after the FDAExtractorAgent processes a protocol PDF.
                                    Forms are filled using real AcroForm fields in official templates.
                                </Typography>
                            </Box>
                        )}
                    </Paper>
                </Grid>
            </Grid>
        </PageShell>
    );
}
