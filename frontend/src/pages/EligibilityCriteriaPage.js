import React, { useState, useEffect, useMemo } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Accordion, AccordionSummary, AccordionDetails,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
    TextField, InputAdornment, Select, MenuItem, FormControl, InputLabel,
    IconButton, Tooltip, LinearProgress, Alert,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import BlockIcon from '@mui/icons-material/Block';
import FilterListIcon from '@mui/icons-material/FilterList';
import SearchIcon from '@mui/icons-material/Search';
import ScienceIcon from '@mui/icons-material/Science';
import BiotechIcon from '@mui/icons-material/Biotech';
import RefreshIcon from '@mui/icons-material/Refresh';
import VerifiedIcon from '@mui/icons-material/Verified';
import AssignmentIcon from '@mui/icons-material/Assignment';
import ShieldIcon from '@mui/icons-material/Shield';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

const LAB_KEYWORDS = [
    'wbc', 'platelets', 'bilirubin', 'transaminases', 'alt', 'ast', 'creatinine',
    'phosphatase', 'ggt', 'glucose', 'electrolytes', 'hemoglobin', 'hematocrit',
    'neutrophil', 'lymphocyte', 'uln', 'mm3', 'mg/dl', 'g/dl', 'iu/l', 'ctcae',
    'ekg', 'ecg', 'qtc', 'qrs', 'pr interval',
];

function isLabCriterion(text) {
    const lower = (text || '').toLowerCase();
    return LAB_KEYWORDS.some(kw => lower.includes(kw));
}

function extractLabInfo(text) {
    const lower = text.toLowerCase();
    const paramPatterns = [
        { key: 'WBC', pattern: /wbc|white blood cell/i },
        { key: 'Platelets', pattern: /platelet/i },
        { key: 'Total Bilirubin', pattern: /bilirubin/i },
        { key: 'ALT/AST', pattern: /transaminase|alt|ast/i },
        { key: 'Creatinine', pattern: /creatinine/i },
        { key: 'Alkaline Phosphatase', pattern: /alkaline phosphatase/i },
        { key: 'GGT', pattern: /ggt|gamma.?glutamyl/i },
        { key: 'Fasting Glucose', pattern: /fasting glucose|glucose/i },
        { key: 'Electrolytes', pattern: /electrolyte/i },
        { key: 'EKG/QTc', pattern: /ekg|ecg|qtc|qrs/i },
    ];
    for (const { key, pattern } of paramPatterns) {
        if (pattern.test(lower)) return key;
    }
    return 'Lab Parameter';
}

function extractRange(text) {
    const rangePatterns = [
        /(\d[\d,.]+\s*[-–]\s*\d[\d,.]+\s*\/?\w*)/,
        /(<\s*\d[\d,.]*\s*x?\s*ULN)/i,
        /(up to\s*\d[\d,.]*\s*\/?\w*)/i,
        /(>\s*\d[\d,.]*\s*(?:and|to)?\s*<?=?\s*\d[\d,.]*)/i,
        /(\d[\d,.]*\s*\/?\w{2,})/,
    ];
    for (const p of rangePatterns) {
        const m = text.match(p);
        if (m) return m[1].trim();
    }
    return 'Within normal range';
}

export default function EligibilityCriteriaPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [criteriaData, setCriteriaData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [searchText, setSearchText] = useState('');

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchTrials = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${API_BASE_URL}${API.trials}`, { headers });
            const list = res.data.trials || [];
            setTrials(list);
            if (list.length > 0 && !selectedTrial) {
                const completed = list.find(t => t.pipeline_status === 'complete');
                setSelectedTrial(completed || list[0]);
            }
        } catch (e) { console.error(e); }
        setLoading(false);
    };

    const fetchCriteria = async (trialId) => {
        try {
            const [trialRes, stateRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
            ]);
            const outputs = trialRes?.data?.pipeline_state?.agent_outputs
                || stateRes?.data?.agent_outputs || {};
            const pd = outputs.protocol_designer || {};
            const result = pd.result?.result || pd.result || pd;
            const pData = result.protocol_data || result;
            if (pData.screening_criteria || pData.inclusion_criteria || pData.exclusion_criteria) {
                setCriteriaData({
                    screening: pData.screening_criteria || [],
                    inclusion: pData.inclusion_criteria || [],
                    exclusion: pData.exclusion_criteria || [],
                    feasibility_score: pData.feasibility_score,
                    feasibility_concerns: pData.feasibility_concerns || [],
                    confidence: pData.confidence || result.criteria_count ? 1.0 : null,
                    protocol_title: pData.protocol_title || '',
                    phase: pData.phase || '',
                    indication: pData.indication || '',
                    drug_name: pData.drug_name,
                    criteria_count: result.criteria_count,
                });
            } else {
                setCriteriaData(null);
            }
        } catch { setCriteriaData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => {
        if (selectedTrial) fetchCriteria(selectedTrial.trial_id || selectedTrial.id);
    }, [selectedTrial]);

    const filteredCriteria = useMemo(() => {
        if (!criteriaData) return null;
        const q = searchText.toLowerCase();
        const filter = (arr) => q ? arr.filter(c => c.toLowerCase().includes(q)) : arr;
        return {
            screening: filter(criteriaData.screening),
            inclusion: filter(criteriaData.inclusion),
            exclusion: filter(criteriaData.exclusion),
        };
    }, [criteriaData, searchText]);

    const labValues = useMemo(() => {
        if (!criteriaData) return [];
        const labs = [];
        const addLabs = (arr, source) => {
            arr.forEach(c => {
                if (isLabCriterion(c)) {
                    labs.push({ parameter: extractLabInfo(c), range: extractRange(c), source, text: c });
                }
            });
        };
        addLabs(criteriaData.screening, 'Screening');
        addLabs(criteriaData.exclusion, 'Exclusion');
        addLabs(criteriaData.inclusion, 'Inclusion');
        return labs;
    }, [criteriaData]);

    const totalCount = criteriaData
        ? criteriaData.screening.length + criteriaData.inclusion.length + criteriaData.exclusion.length
        : 0;

    return (
        <PageShell
            title="Eligibility Criteria"
            subtitle="AI-extracted screening, inclusion, and exclusion criteria from protocol PDF"
            actions={<Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchCriteria(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>}
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2.5, minWidth: 360 }}>
                    <InputLabel>Select Trial</InputLabel>
                    <Select
                        value={selectedTrial?.trial_id || ''}
                        label="Select Trial"
                        onChange={(e) => {
                            const t = trials.find(tr => tr.trial_id === e.target.value);
                            setSelectedTrial(t || null);
                        }}
                    >
                        {trials.map((t) => (
                            <MenuItem key={t.id} value={t.trial_id}>
                                {t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            {!selectedTrial ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <AssignmentIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">Select a trial to view eligibility criteria</Typography>
                </Paper>
            ) : !criteriaData ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <ScienceIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No criteria data available</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        Criteria will appear after the Protocol Designer agent completes analysis.
                    </Typography>
                </Paper>
            ) : (
                <>
                    {/* Summary Header */}
                    <Paper sx={{ p: 2.5, mb: 2.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
                            <Box>
                                <Typography variant="subtitle1" fontWeight={700}>
                                    {totalCount} Total Criteria Extracted
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                                    {criteriaData.protocol_title?.slice(0, 100) || selectedTrial?.trial_id}
                                </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                                <Chip icon={<FilterListIcon sx={{ fontSize: 14 }} />}
                                    label={`${criteriaData.screening.length} Screening`}
                                    sx={{ bgcolor: PALETTE.infoBg, color: PALETTE.info, fontWeight: 700, fontSize: '0.75rem' }} />
                                <Chip icon={<CheckCircleIcon sx={{ fontSize: 14 }} />}
                                    label={`${criteriaData.inclusion.length} Inclusion`}
                                    sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700, fontSize: '0.75rem' }} />
                                <Chip icon={<BlockIcon sx={{ fontSize: 14 }} />}
                                    label={`${criteriaData.exclusion.length} Exclusion`}
                                    sx={{ bgcolor: PALETTE.errorBg, color: PALETTE.error, fontWeight: 700, fontSize: '0.75rem' }} />
                                {labValues.length > 0 && (
                                    <Chip icon={<BiotechIcon sx={{ fontSize: 14 }} />}
                                        label={`${labValues.length} Lab Values`}
                                        sx={{ bgcolor: PALETTE.agentBg, color: PALETTE.agent, fontWeight: 700, fontSize: '0.75rem' }} />
                                )}
                            </Box>
                        </Box>

                        <Box sx={{ display: 'flex', gap: 2, mt: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                            {criteriaData.feasibility_score != null && (
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <Typography variant="caption" fontWeight={600} color="text.secondary">Feasibility</Typography>
                                    <LinearProgress variant="determinate" value={criteriaData.feasibility_score * 100}
                                        sx={{ width: 80, height: 6, borderRadius: 3, bgcolor: 'rgba(0,0,0,0.06)',
                                            '& .MuiLinearProgress-bar': {
                                                bgcolor: criteriaData.feasibility_score > 0.7 ? PALETTE.success : PALETTE.warning,
                                                borderRadius: 3,
                                            } }} />
                                    <Chip label={`${(criteriaData.feasibility_score * 100).toFixed(0)}%`} size="small"
                                        sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700,
                                            bgcolor: criteriaData.feasibility_score > 0.7 ? PALETTE.successBg : PALETTE.warningBg,
                                            color: criteriaData.feasibility_score > 0.7 ? PALETTE.success : PALETTE.warning }} />
                                </Box>
                            )}
                            {criteriaData.confidence != null && (
                                <Tooltip title="AI confidence in the completeness of criteria extraction">
                                    <Chip icon={<VerifiedIcon sx={{ fontSize: 14 }} />}
                                        label={`AI Confidence: ${(criteriaData.confidence * 100).toFixed(0)}%`}
                                        size="small"
                                        sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700,
                                            bgcolor: criteriaData.confidence > 0.8 ? PALETTE.successBg : PALETTE.warningBg,
                                            color: criteriaData.confidence > 0.8 ? PALETTE.success : PALETTE.warning }} />
                                </Tooltip>
                            )}
                        </Box>
                    </Paper>

                    {/* Search */}
                    <TextField
                        size="small" fullWidth placeholder="Search criteria by keyword..."
                        value={searchText} onChange={(e) => setSearchText(e.target.value)}
                        InputProps={{
                            startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: PALETTE.slateMuted }} /></InputAdornment>,
                        }}
                        sx={{ mb: 2.5 }}
                    />

                    <Grid container spacing={2.5}>
                        {/* Left Column: Criteria Sections */}
                        <Grid item xs={12} md={8}>
                            {/* Screening Criteria */}
                            <Accordion defaultExpanded sx={{ mb: 1.5, '&:before': { display: 'none' }, borderRadius: '8px !important', overflow: 'hidden', border: `1px solid ${PALETTE.infoBorder}` }}>
                                <AccordionSummary expandIcon={<ExpandMoreIcon />}
                                    sx={{ bgcolor: PALETTE.infoBg, '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1 } }}>
                                    <FilterListIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                    <Typography fontWeight={700} sx={{ color: PALETTE.info }}>Screening Criteria</Typography>
                                    <Chip label={filteredCriteria.screening.length} size="small"
                                        sx={{ ml: 'auto', mr: 1, height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: 'rgba(2,132,199,0.15)', color: PALETTE.info }} />
                                </AccordionSummary>
                                <AccordionDetails sx={{ p: 0 }}>
                                    {filteredCriteria.screening.map((c, i) => (
                                        <Box key={i} sx={{
                                            display: 'flex', gap: 1.5, p: 1.5, alignItems: 'flex-start',
                                            borderBottom: `1px solid ${PALETTE.borderLight}`,
                                            '&:hover': { bgcolor: 'rgba(0,0,0,0.015)' },
                                        }}>
                                            <Chip label={i + 1} size="small"
                                                sx={{ minWidth: 28, height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: PALETTE.infoBg, color: PALETTE.info }} />
                                            <Box sx={{ flex: 1 }}>
                                                <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{c}</Typography>
                                                {isLabCriterion(c) && (
                                                    <Chip icon={<BiotechIcon sx={{ fontSize: 12 }} />} label="Lab Value" size="small"
                                                        sx={{ mt: 0.5, height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                                )}
                                            </Box>
                                        </Box>
                                    ))}
                                    {filteredCriteria.screening.length === 0 && (
                                        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                                            {searchText ? 'No matching screening criteria' : 'No screening criteria extracted'}
                                        </Typography>
                                    )}
                                </AccordionDetails>
                            </Accordion>

                            {/* Inclusion Criteria */}
                            <Accordion defaultExpanded sx={{ mb: 1.5, '&:before': { display: 'none' }, borderRadius: '8px !important', overflow: 'hidden', border: `1px solid ${PALETTE.successBorder}` }}>
                                <AccordionSummary expandIcon={<ExpandMoreIcon />}
                                    sx={{ bgcolor: PALETTE.successBg, '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1 } }}>
                                    <CheckCircleIcon sx={{ color: PALETTE.success, fontSize: 20 }} />
                                    <Typography fontWeight={700} sx={{ color: PALETTE.success }}>Inclusion Criteria</Typography>
                                    <Chip label={filteredCriteria.inclusion.length} size="small"
                                        sx={{ ml: 'auto', mr: 1, height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: 'rgba(5,150,105,0.15)', color: PALETTE.success }} />
                                </AccordionSummary>
                                <AccordionDetails sx={{ p: 0 }}>
                                    {filteredCriteria.inclusion.map((c, i) => (
                                        <Box key={i} sx={{
                                            display: 'flex', gap: 1.5, p: 1.5, alignItems: 'flex-start',
                                            borderBottom: `1px solid ${PALETTE.borderLight}`,
                                            '&:hover': { bgcolor: 'rgba(0,0,0,0.015)' },
                                        }}>
                                            <CheckCircleIcon sx={{ fontSize: 18, color: PALETTE.success, mt: 0.3 }} />
                                            <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5, flex: 1 }}>{c}</Typography>
                                        </Box>
                                    ))}
                                    {filteredCriteria.inclusion.length === 0 && (
                                        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                                            {searchText ? 'No matching inclusion criteria' : 'No inclusion criteria extracted'}
                                        </Typography>
                                    )}
                                </AccordionDetails>
                            </Accordion>

                            {/* Exclusion Criteria */}
                            <Accordion defaultExpanded sx={{ mb: 1.5, '&:before': { display: 'none' }, borderRadius: '8px !important', overflow: 'hidden', border: `1px solid ${PALETTE.errorBorder}` }}>
                                <AccordionSummary expandIcon={<ExpandMoreIcon />}
                                    sx={{ bgcolor: PALETTE.errorBg, '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1 } }}>
                                    <BlockIcon sx={{ color: PALETTE.error, fontSize: 20 }} />
                                    <Typography fontWeight={700} sx={{ color: PALETTE.error }}>Exclusion Criteria</Typography>
                                    <Chip label={filteredCriteria.exclusion.length} size="small"
                                        sx={{ ml: 'auto', mr: 1, height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: 'rgba(225,29,72,0.12)', color: PALETTE.error }} />
                                </AccordionSummary>
                                <AccordionDetails sx={{ p: 0 }}>
                                    {(() => {
                                        const labItems = filteredCriteria.exclusion.filter(c => isLabCriterion(c));
                                        const nonLabItems = filteredCriteria.exclusion.filter(c => !isLabCriterion(c));
                                        return (
                                            <>
                                                {nonLabItems.map((c, i) => (
                                                    <Box key={`nl-${i}`} sx={{
                                                        display: 'flex', gap: 1.5, p: 1.5, alignItems: 'flex-start',
                                                        borderBottom: `1px solid ${PALETTE.borderLight}`,
                                                        '&:hover': { bgcolor: 'rgba(0,0,0,0.015)' },
                                                    }}>
                                                        <BlockIcon sx={{ fontSize: 18, color: PALETTE.error, mt: 0.3 }} />
                                                        <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5, flex: 1 }}>{c}</Typography>
                                                    </Box>
                                                ))}
                                                {labItems.length > 0 && (
                                                    <>
                                                        <Box sx={{ px: 2, py: 1.5, bgcolor: 'rgba(124,58,237,0.04)', borderTop: `2px solid ${PALETTE.agentBorder}`, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                                <BiotechIcon sx={{ fontSize: 18, color: PALETTE.agent }} />
                                                                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.agent }}>
                                                                    Lab Requirements ({labItems.length})
                                                                </Typography>
                                                            </Box>
                                                        </Box>
                                                        {labItems.map((c, i) => (
                                                            <Box key={`lab-${i}`} sx={{
                                                                display: 'flex', gap: 1.5, p: 1.5, pl: 3, alignItems: 'flex-start',
                                                                borderBottom: `1px solid ${PALETTE.borderLight}`,
                                                                bgcolor: 'rgba(124,58,237,0.015)',
                                                                '&:hover': { bgcolor: 'rgba(124,58,237,0.04)' },
                                                            }}>
                                                                <BiotechIcon sx={{ fontSize: 16, color: PALETTE.agent, mt: 0.3 }} />
                                                                <Box sx={{ flex: 1 }}>
                                                                    <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{c}</Typography>
                                                                    <Chip label={extractRange(c)} size="small"
                                                                        sx={{ mt: 0.5, height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                                                </Box>
                                                            </Box>
                                                        ))}
                                                    </>
                                                )}
                                            </>
                                        );
                                    })()}
                                    {filteredCriteria.exclusion.length === 0 && (
                                        <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                                            {searchText ? 'No matching exclusion criteria' : 'No exclusion criteria extracted'}
                                        </Typography>
                                    )}
                                </AccordionDetails>
                            </Accordion>
                        </Grid>

                        {/* Right Column: Lab Values Panel */}
                        <Grid item xs={12} md={4}>
                            <Paper sx={{ p: 2, position: 'sticky', top: 16, border: `1px solid ${PALETTE.agentBorder}` }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <BiotechIcon sx={{ color: PALETTE.agent, fontSize: 20 }} />
                                    <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.agent }}>
                                        Lab Values Summary
                                    </Typography>
                                </Box>

                                {labValues.length === 0 ? (
                                    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                                        No lab value criteria detected
                                    </Typography>
                                ) : (
                                    <TableContainer sx={{ maxHeight: 500 }}>
                                        <Table size="small" stickyHeader>
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Parameter</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Range</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: PALETTE.agentBg }}>Source</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {labValues.map((lv, i) => (
                                                    <Tooltip key={i} title={lv.text} placement="left" arrow>
                                                        <TableRow hover sx={{ cursor: 'help' }}>
                                                            <TableCell sx={{ fontSize: '0.75rem', fontWeight: 600 }}>{lv.parameter}</TableCell>
                                                            <TableCell>
                                                                <Chip label={lv.range} size="small"
                                                                    sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                                            </TableCell>
                                                            <TableCell>
                                                                <Chip label={lv.source} size="small"
                                                                    sx={{
                                                                        height: 18, fontSize: '0.6rem', fontWeight: 600,
                                                                        bgcolor: lv.source === 'Exclusion' ? PALETTE.errorBg : PALETTE.infoBg,
                                                                        color: lv.source === 'Exclusion' ? PALETTE.error : PALETTE.info,
                                                                    }} />
                                                            </TableCell>
                                                        </TableRow>
                                                    </Tooltip>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                )}
                            </Paper>

                            {criteriaData.feasibility_concerns?.length > 0 && (
                                <Paper sx={{ p: 2, mt: 2, border: `1px solid ${PALETTE.warningBorder}` }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                        <ShieldIcon sx={{ color: PALETTE.warning, fontSize: 18 }} />
                                        <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.warning }}>
                                            Feasibility Concerns
                                        </Typography>
                                    </Box>
                                    {criteriaData.feasibility_concerns.map((c, i) => (
                                        <Alert key={i} severity="warning" sx={{ mb: 1, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                            {c}
                                        </Alert>
                                    ))}
                                </Paper>
                            )}
                        </Grid>
                    </Grid>
                </>
            )}
        </PageShell>
    );
}
