import React, { useState, useEffect } from 'react';
import {
    Box, Paper, Typography, Grid, Chip, Select, MenuItem, FormControl, InputLabel,
    IconButton, Tooltip, Divider,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import CampaignIcon from '@mui/icons-material/Campaign';
import EmailIcon from '@mui/icons-material/Email';
import SmsIcon from '@mui/icons-material/Sms';
import GroupsIcon from '@mui/icons-material/Groups';
import AccessibilityNewIcon from '@mui/icons-material/AccessibilityNew';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PALETTE from '../constants/colors';

export default function RecruitmentPage() {
    const [trials, setTrials] = useState([]);
    const [selectedTrial, setSelectedTrial] = useState(null);
    const [data, setData] = useState(null);
    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const fetchTrials = async () => {
        try {
            const res = await axios.get(`${API_BASE_URL}${API.trials}`, { headers });
            const list = res.data.trials || [];
            setTrials(list);
            if (list.length > 0 && !selectedTrial) setSelectedTrial(list.find(t => t.pipeline_status === 'complete') || list[0]);
        } catch (e) { console.error(e); }
    };

    const fetchData = async (trialId) => {
        try {
            const [trialRes, stateRes] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
            ]);
            const outputs = trialRes?.data?.pipeline_state?.agent_outputs || stateRes?.data?.agent_outputs || {};
            const raw = outputs.recruitment_agent || {};
            const result = raw.result?.result || raw.result || raw;
            setData(result.status ? result : null);
        } catch { setData(null); }
    };

    useEffect(() => { fetchTrials(); }, []);
    useEffect(() => { if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }, [selectedTrial]);

    const summary = data?.patient_summary || {};
    const outreach = data?.outreach_template || {};
    const equity = data?.equity_considerations || [];

    return (
        <PageShell
            title="Recruitment"
            subtitle="Patient-facing summaries, outreach templates, and equity considerations"
            actions={<Tooltip title="Refresh"><IconButton onClick={() => { fetchTrials(); if (selectedTrial) fetchData(selectedTrial.trial_id || selectedTrial.id); }} size="small"><RefreshIcon /></IconButton></Tooltip>}
        >
            {trials.length > 0 && (
                <FormControl size="small" sx={{ mb: 2.5, minWidth: 360 }}>
                    <InputLabel>Select Trial</InputLabel>
                    <Select value={selectedTrial?.trial_id || ''} label="Select Trial"
                        onChange={(e) => setSelectedTrial(trials.find(t => t.trial_id === e.target.value) || null)}>
                        {trials.map((t) => (<MenuItem key={t.id} value={t.trial_id}>{t.trial_id} — {(t.phase || '').replace(/_/g, ' ')} · {(t.drug_name || 'N/A').substring(0, 30)}{t.created_by ? ` · by ${t.created_by}` : ''}{t.pipeline_status === 'complete' ? ' ✓' : ''}</MenuItem>))}
                    </Select>
                </FormControl>
            )}

            {!data ? (
                <Paper sx={{ p: 5, textAlign: 'center' }}>
                    <CampaignIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                    <Typography variant="h6" color="text.secondary">No recruitment data available</Typography>
                </Paper>
            ) : (
                <Grid container spacing={2.5}>
                    {/* Patient Summary */}
                    {Object.keys(summary).length > 0 && (
                        <Grid item xs={12} md={7}>
                            <Paper sx={{ p: 2.5, height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <GroupsIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Patient-Friendly Summary</Typography>
                                </Box>
                                {summary.title && <Typography variant="h6" fontWeight={700} sx={{ mb: 1.5, color: PALETTE.navy }}>{summary.title}</Typography>}
                                {[
                                    { label: 'What is this study?', value: summary.what_is_study },
                                    { label: 'Who can participate?', value: summary.who_can_participate },
                                    { label: 'What to expect', value: summary.what_to_expect },
                                    { label: 'Risks & Benefits', value: summary.risks_benefits },
                                    { label: 'Contact Information', value: summary.contact_info },
                                ].filter(s => s.value).map((section, i) => (
                                    <Box key={i} sx={{ mb: 2 }}>
                                        <Typography variant="subtitle2" fontWeight={700} color="primary.main" sx={{ mb: 0.5 }}>{section.label}</Typography>
                                        <Typography variant="body2" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{section.value}</Typography>
                                        {i < 4 && <Divider sx={{ mt: 2 }} />}
                                    </Box>
                                ))}
                            </Paper>
                        </Grid>
                    )}

                    {/* Outreach Templates + Equity */}
                    <Grid item xs={12} md={5}>
                        {Object.keys(outreach).length > 0 && (
                            <Paper sx={{ p: 2.5, mb: 2.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <EmailIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Outreach Template</Typography>
                                </Box>
                                {outreach.email_subject && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">EMAIL SUBJECT</Typography>
                                        <Paper variant="outlined" sx={{ p: 1.5, mt: 0.5, bgcolor: PALETTE.bgAlt }}>
                                            <Typography variant="body2" fontWeight={600}>{outreach.email_subject}</Typography>
                                        </Paper>
                                    </Box>
                                )}
                                {outreach.email_body && (
                                    <Box sx={{ mb: 2 }}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary">EMAIL BODY</Typography>
                                        <Paper variant="outlined" sx={{ p: 1.5, mt: 0.5, bgcolor: PALETTE.bgAlt }}>
                                            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: '0.85rem' }}>{outreach.email_body}</Typography>
                                        </Paper>
                                    </Box>
                                )}
                                {outreach.sms_message && (
                                    <Box>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                                            <SmsIcon sx={{ fontSize: 14, color: PALETTE.slateMuted }} />
                                            <Typography variant="caption" fontWeight={700} color="text.secondary">SMS MESSAGE</Typography>
                                        </Box>
                                        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: PALETTE.tealBg }}>
                                            <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>{outreach.sms_message}</Typography>
                                        </Paper>
                                    </Box>
                                )}
                            </Paper>
                        )}

                        {equity.length > 0 && (
                            <Paper sx={{ p: 2.5, border: `1px solid ${PALETTE.agentBorder}` }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                                    <AccessibilityNewIcon sx={{ color: PALETTE.agent, fontSize: 20 }} />
                                    <Typography variant="subtitle1" fontWeight={700}>Equity & Inclusion</Typography>
                                </Box>
                                {equity.map((e, i) => (
                                    <Box key={i} sx={{ display: 'flex', gap: 1, mb: 1, alignItems: 'flex-start' }}>
                                        <Chip label={i + 1} size="small" sx={{ minWidth: 24, height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: PALETTE.agentBg, color: PALETTE.agent }} />
                                        <Typography variant="body2" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{e}</Typography>
                                    </Box>
                                ))}
                            </Paper>
                        )}
                    </Grid>
                </Grid>
            )}
        </PageShell>
    );
}
