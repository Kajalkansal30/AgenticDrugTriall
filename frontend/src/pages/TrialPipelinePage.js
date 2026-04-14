import React, { useState, useEffect, useRef } from 'react';
import { Box, Paper, TextField, Button, Typography, Grid, Alert, Chip, LinearProgress } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import LoopIcon from '@mui/icons-material/Loop';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ShieldIcon from '@mui/icons-material/Shield';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PageShell from '../components/PageShell';
import PipelineStepper from '../components/PipelineStepper';
import AgentReasoningCard from '../components/AgentReasoningCard';
import ExplainableLabel from '../components/ExplainableLabel';
import useSSE from '../hooks/useSSE';
import PALETTE from '../constants/colors';

export default function TrialPipelinePage() {
    const navigate = useNavigate();
    const [trialName, setTrialName] = useState('');
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [activeTrialId, setActiveTrialId] = useState(null);
    const [completedAgents, setCompletedAgents] = useState([]);
    const [currentAgent, setCurrentAgent] = useState('');
    const [pdfFile, setPdfFile] = useState(null);
    const [feedbackEvents, setFeedbackEvents] = useState([]);
    const [detectedPhase, setDetectedPhase] = useState(null);
    const fileInputRef = useRef(null);

    const { events, connected } = useSSE(activeTrialId);

    useEffect(() => {
        if (events.length > 0) {
            const latestEvent = events[0];
            if (latestEvent.agent && latestEvent.agent !== currentAgent) {
                setCurrentAgent(latestEvent.agent);
                if (latestEvent.data?.action === 'auto_execute' || latestEvent.data?.action === 'recommend') {
                    setCompletedAgents((prev) => {
                        const agentName = latestEvent.agent;
                        if (!prev.includes(agentName)) return [...prev, agentName];
                        return prev;
                    });
                }
            }
            if (latestEvent.data?.detected_phase) {
                setDetectedPhase(latestEvent.data.detected_phase);
            }
            if (latestEvent.data?.feedback || latestEvent.message?.includes('Feedback') || latestEvent.message?.includes('Re-running')) {
                setFeedbackEvents((prev) => [latestEvent, ...prev].slice(0, 20));
            }
        }
    }, [events]);

    useEffect(() => {
        if (!activeTrialId) return;
        const token = localStorage.getItem('agentictrial_token');
        if (!token) return;

        const pollState = () => {
            axios.get(`${API_BASE_URL}${API.fdaTrialState(activeTrialId)}`, { headers: { Authorization: `Bearer ${token}` } })
                .then((r) => {
                    const state = r.data;
                    if (state.phase && !detectedPhase) {
                        setDetectedPhase(state.phase);
                    }
                    const done = state.completed_agents || [];
                    if (done.length > completedAgents.length) {
                        setCompletedAgents(done.filter((a) => a !== 'deid_agent'));
                    }
                    const running = state.running_agents || [];
                    if (running.length > 0) {
                        setCurrentAgent(running[running.length - 1]);
                    }
                })
                .catch(() => {});
        };

        pollState();
        const interval = setInterval(pollState, 10000);
        return () => clearInterval(interval);
    }, [activeTrialId]);

    const runPipeline = async () => {
        if (!pdfFile) return;
        setRunning(true);
        setError('');
        setResult(null);
        setCompletedAgents([]);
        setCurrentAgent('');
        setFeedbackEvents([]);
        setDetectedPhase(null);
        try {
            const token = localStorage.getItem('agentictrial_token');
            const formData = new FormData();
            formData.append('file', pdfFile);
            if (trialName.trim()) {
                formData.append('trial_id', trialName.trim());
            }
            const resp = await axios.post(`${API_BASE_URL}${API.fdaUpload}`, formData, {
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
                timeout: 300000,
            });
            setResult(resp.data);
            setActiveTrialId(resp.data.trial_id || trialName);
        } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.detail || 'Pipeline failed');
        }
        setRunning(false);
    };

    const resetForm = () => {
        setActiveTrialId(null);
        setResult(null);
        setTrialName('');
        setCompletedAgents([]);
        setCurrentAgent('');
        setPdfFile(null);
        setFeedbackEvents([]);
        setDetectedPhase(null);
    };

    const handleFileSelect = (e) => {
        const file = e.target.files[0];
        if (file && file.type === 'application/pdf') {
            setPdfFile(file);
        }
    };

    const pipelineActive = !!activeTrialId;

    return (
        <PageShell
            title="Start New Trial"
            subtitle="Upload a clinical protocol PDF — agents autonomously extract data, detect phase, and run the full pipeline"
            actions={
                <Chip
                    icon={<Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: connected ? '#22C55E' : '#EF4444' }} />}
                    label={connected ? 'Live' : 'Connecting...'}
                    variant="outlined" size="small" sx={{ fontWeight: 600 }}
                />
            }
        >
            <Grid container spacing={3}>
                <Grid item xs={12} md={5}>
                    <Paper sx={{ p: 3, mb: 2 }}>
                        {!pipelineActive && (
                            <>
                                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                                    <ExplainableLabel term="IND">Upload Protocol PDF</ExplainableLabel>
                                </Typography>
                                <Typography variant="body2" color="text.secondary" mb={2}>
                                    The <ExplainableLabel term="FDAExtractor">FDAExtractorAgent</ExplainableLabel> will
                                    automatically extract drug name, indication, phase, and all FDA form fields from your PDF.
                                    No manual input required.
                                </Typography>

                                <Box sx={{
                                    display: 'flex', alignItems: 'center', gap: 1, p: 1.5, mb: 2,
                                    bgcolor: '#E8F5E9', borderRadius: 1.5, border: '1px solid #C8E6C9',
                                }}>
                                    <ShieldIcon sx={{ fontSize: 18, color: '#2E7D32' }} />
                                    <Box>
                                        <Typography variant="caption" fontWeight={700} color="#2E7D32">
                                            <ExplainableLabel term="DeIDAgent">HIPAA De-Identification</ExplainableLabel>
                                        </Typography>
                                        <Typography variant="caption" display="block" color="#388E3C" sx={{ fontSize: '0.65rem' }}>
                                            All patient data is automatically de-identified (Safe Harbor method) before entering the agent pipeline
                                        </Typography>
                                    </Box>
                                </Box>
                            </>
                        )}
                        {pipelineActive && (
                            <Typography variant="subtitle2" fontWeight={700} mb={1}>
                                Pipeline Running — {activeTrialId}
                            </Typography>
                        )}

                        <Box sx={{
                            border: `2px dashed ${pdfFile ? PALETTE.teal : PALETTE.borderLight}`,
                            borderRadius: 2, p: 4, mb: 2, textAlign: 'center',
                            bgcolor: pdfFile ? 'rgba(13,148,136,0.05)' : 'transparent',
                            cursor: pipelineActive ? 'default' : 'pointer',
                            transition: 'all 0.2s',
                            '&:hover': pipelineActive ? {} : { borderColor: PALETTE.teal, bgcolor: 'rgba(13,148,136,0.03)' },
                        }}
                            onClick={() => !pipelineActive && fileInputRef.current?.click()}
                            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                            onDrop={(e) => {
                                e.preventDefault(); e.stopPropagation();
                                const file = e.dataTransfer.files[0];
                                if (file?.type === 'application/pdf') { setPdfFile(file); }
                            }}
                        >
                            <input ref={fileInputRef} type="file" accept=".pdf" hidden onChange={handleFileSelect} />
                            {pdfFile ? (
                                <Box>
                                    <PictureAsPdfIcon sx={{ fontSize: 40, color: PALETTE.teal, mb: 1 }} />
                                    <Typography variant="body1" fontWeight={700}>{pdfFile.name}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {(pdfFile.size / 1024 / 1024).toFixed(1)} MB
                                    </Typography>
                                    {!pipelineActive && (
                                        <Button size="small" onClick={(e) => { e.stopPropagation(); setPdfFile(null); }}
                                            sx={{ display: 'block', mx: 'auto', mt: 1, color: PALETTE.error, textTransform: 'none', fontSize: '0.75rem' }}>
                                            Remove
                                        </Button>
                                    )}
                                </Box>
                            ) : (
                                <Box>
                                    <CloudUploadIcon sx={{ fontSize: 48, color: PALETTE.slateMuted, mb: 1 }} />
                                    <Typography variant="body1" color="text.secondary" fontWeight={600}>
                                        Drag & drop protocol PDF
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary" mt={0.5}>
                                        or click to browse
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                                        Supported: Clinical trial protocol PDFs (IND, NDA, Phase I-IV)
                                    </Typography>
                                </Box>
                            )}
                        </Box>

                        <TextField fullWidth size="small" label="Trial Name (optional)" value={trialName}
                            onChange={(e) => setTrialName(e.target.value)} sx={{ mb: 2 }}
                            placeholder="Auto-generated if blank"
                            disabled={pipelineActive}
                            helperText="Leave blank and a unique ID will be generated automatically"
                        />

                        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

                        {!pipelineActive ? (
                            <Button variant="contained" startIcon={<PlayArrowIcon />} onClick={runPipeline}
                                disabled={running || !pdfFile} fullWidth
                                sx={{ bgcolor: PALETTE.teal, py: 1.5, fontSize: '1rem', '&:hover': { bgcolor: '#0F766E' } }}>
                                {running ? 'Launching Pipeline...' : 'Launch Agent Pipeline'}
                            </Button>
                        ) : (
                            <Box sx={{ display: 'flex', gap: 1 }}>
                                <Button variant="outlined" onClick={resetForm} sx={{ flex: 1, py: 1.5 }}>
                                    Start New Trial
                                </Button>
                                <Button variant="contained" startIcon={<OpenInNewIcon />}
                                    onClick={() => window.open(`/agentictrial/trial/${activeTrialId}`, '_blank')}
                                    sx={{ flex: 1, py: 1.5, bgcolor: PALETTE.teal, '&:hover': { bgcolor: '#0F766E' } }}>
                                    View Trial Detail
                                </Button>
                            </Box>
                        )}

                        {result && (
                            <Alert severity="success" sx={{ mt: 2 }} icon={<CheckCircleIcon />}>
                                <strong>Pipeline Launched:</strong> {result.trial_id || result.id}
                                <br />
                                <Typography variant="caption">
                                    PDF uploaded — FDAExtractorAgent will auto-detect phase and extract all fields.
                                    {detectedPhase && (
                                        <><br /><strong>Detected Phase: </strong>{detectedPhase.replace('_', ' ')}</>
                                    )}
                                </Typography>
                            </Alert>
                        )}
                    </Paper>

                    {/* Existing trials list moved to Dashboard */}
                </Grid>

                <Grid item xs={12} md={7}>
                    <Paper sx={{ p: 3, mb: 2 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                            <Typography variant="subtitle2" fontWeight={700}>
                                <ExplainableLabel term="Orchestrator">Pipeline Progress</ExplainableLabel>
                            </Typography>
                            {pipelineActive && (
                                <Chip label={activeTrialId} size="small" sx={{ bgcolor: PALETTE.tealBg, color: PALETTE.teal, fontWeight: 700, fontSize: '0.7rem' }} />
                            )}
                            {detectedPhase && (
                                <Chip label={`Auto: ${detectedPhase.replace('_', ' ')}`} size="small"
                                    sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700, fontSize: '0.7rem' }} />
                            )}
                        </Box>
                        <Box sx={{ mt: 1 }}>
                            <PipelineStepper agentChain={completedAgents} currentAgent={currentAgent} phase={detectedPhase || 'PHASE_I'} failedAgents={[]} />
                        </Box>
                        {pipelineActive && events.length === 0 && (
                            <Box sx={{ mt: 2 }}>
                                <Typography variant="caption" color="text.secondary">
                                    Waiting for agents to start processing...
                                </Typography>
                                <LinearProgress sx={{ mt: 1, borderRadius: 2 }} />
                            </Box>
                        )}
                    </Paper>

                    {feedbackEvents.length > 0 && (
                        <Paper sx={{ p: 2.5, mb: 2, border: `1px solid ${PALETTE.gate}22` }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={1.5} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <LoopIcon sx={{ fontSize: 16, color: PALETTE.gate }} />
                                Agent Feedback & Re-runs
                                <Chip label={feedbackEvents.length} size="small" sx={{ ml: 1, bgcolor: `${PALETTE.gate}22`, color: PALETTE.gate, fontSize: '0.65rem', fontWeight: 700, height: 18 }} />
                            </Typography>
                            {feedbackEvents.slice(0, 5).map((evt, i) => (
                                <Box key={i} sx={{ p: 1.5, mb: 1, bgcolor: `${PALETTE.gate}08`, borderRadius: 1.5, borderLeft: `3px solid ${PALETTE.gate}` }}>
                                    <Typography variant="caption" fontWeight={700} color={PALETTE.gate}>
                                        {evt.agent} {evt.message?.includes('Re-running') ? '↻ RE-RUN' : '← FEEDBACK'}
                                    </Typography>
                                    <Typography variant="body2" sx={{ fontSize: '0.75rem', mt: 0.5 }}>{evt.message}</Typography>
                                </Box>
                            ))}
                        </Paper>
                    )}

                    {events.length > 0 && (
                        <Paper sx={{ p: 2.5 }}>
                            <Typography variant="subtitle2" fontWeight={700} mb={2}>
                                Agent Activity
                                <Chip label={`${events.length} events`} size="small" sx={{ ml: 1, bgcolor: PALETTE.infoBg, color: PALETTE.info, fontSize: '0.65rem', fontWeight: 700, height: 18 }} />
                            </Typography>
                            <Box sx={{ maxHeight: 500, overflow: 'auto' }}>
                                {events.slice(0, 20).map((evt, i) => (
                                    <AgentReasoningCard
                                        key={i}
                                        agentName={evt.agent}
                                        reasoning={evt.message}
                                        confidence={evt.data?.confidence}
                                        action={evt.data?.action}
                                    />
                                ))}
                            </Box>
                        </Paper>
                    )}

                    {!pipelineActive && events.length === 0 && (
                        <Paper sx={{ p: 5, textAlign: 'center' }}>
                            <SmartToyIcon sx={{ fontSize: 56, color: PALETTE.slateMuted, mb: 1.5 }} />
                            <Typography variant="h6" color="text.secondary" fontWeight={600}>
                                Pipeline Progress
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: 440, mx: 'auto' }}>
                                Agent pipeline status and real-time progress will appear here once you upload a protocol PDF and launch the pipeline.
                            </Typography>
                        </Paper>
                    )}
                </Grid>
            </Grid>
        </PageShell>
    );
}
