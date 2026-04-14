import React, { useState } from 'react';
import {
    Box, Button, TextField, Paper, Typography, Collapse, IconButton, Tooltip,
    CircularProgress, Alert,
} from '@mui/material';
import ThumbUpIcon from '@mui/icons-material/ThumbUp';
import FlagIcon from '@mui/icons-material/Flag';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import RateReviewIcon from '@mui/icons-material/RateReview';
import ReplayIcon from '@mui/icons-material/Replay';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import PALETTE from '../constants/colors';

export default function AgentReviewBar({
    agentName,
    isComplete,
    feedbackSent,
    onApprove,
    onReject,
    rerunning,
    onOpenModal,
    flaggedNote,
    rerunCount = 0,
}) {
    const [flagOpen, setFlagOpen] = useState(false);
    const [note, setNote] = useState('');
    const [approvingSubmit, setApprovingSubmit] = useState(false);
    const [flagSubmit, setFlagSubmit] = useState(false);

    const wasApproved = feedbackSent === 'approved';
    const wasFlagged = feedbackSent === 'flagged';
    const isRerunComplete = feedbackSent === 'rerun_complete';

    if (!isComplete && !wasFlagged) return null;

    if (wasFlagged) {
        return (
            <Paper elevation={0} sx={{
                mb: 2, p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5,
                bgcolor: PALETTE.warningBg, border: `1px solid ${PALETTE.warningBorder}`,
                borderRadius: 2,
            }}>
                <ReplayIcon sx={{ color: PALETTE.warning, fontSize: 20 }} />
                <Typography variant="body2" fontWeight={600} sx={{ color: PALETTE.warning, flex: 1 }}>
                    Flagged &mdash; Agent is re-analyzing with your feedback
                </Typography>
            </Paper>
        );
    }

    if (wasApproved) {
        return (
            <Paper elevation={0} sx={{
                mb: 2, p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5,
                bgcolor: PALETTE.successBg, border: `1px solid ${PALETTE.successBorder}`,
                borderRadius: 2,
            }}>
                <CheckCircleIcon sx={{ color: PALETTE.success, fontSize: 20 }} />
                <Typography variant="body2" fontWeight={600} sx={{ color: PALETTE.success, flex: 1 }}>
                    Approved
                </Typography>
            </Paper>
        );
    }

    const handleApprove = async () => {
        setApprovingSubmit(true);
        await onApprove(agentName);
        setApprovingSubmit(false);
    };

    const handleFlag = async () => {
        if (!note.trim()) return;
        setFlagSubmit(true);
        await onReject(agentName, note);
        setFlagSubmit(false);
        setFlagOpen(false);
        setNote('');
    };

    if (isRerunComplete) {
        return (
            <Paper elevation={0} sx={{
                mb: 2, border: `1px solid ${PALETTE.infoBorder || PALETTE.info}`,
                borderRadius: 2, overflow: 'hidden',
            }}>
                <Box sx={{
                    p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5,
                    bgcolor: PALETTE.infoBg || 'rgba(14,165,233,0.06)', flexWrap: 'wrap',
                }}>
                    <AutorenewIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                    <Typography variant="body2" fontWeight={600} sx={{ color: PALETTE.navy, flex: 1, minWidth: 120 }}>
                        Rerun Complete &mdash; Review Updated Results
                    </Typography>
                    {onOpenModal && (
                        <Tooltip title="Open detailed review modal">
                            <Button
                                size="small"
                                onClick={onOpenModal}
                                sx={{ textTransform: 'none', color: PALETTE.slate, fontWeight: 600, minWidth: 'auto', fontSize: '0.8rem' }}
                            >
                                Details
                            </Button>
                        </Tooltip>
                    )}
                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={flagSubmit ? <CircularProgress size={14} color="inherit" /> : <FlagIcon sx={{ fontSize: 16 }} />}
                        onClick={() => setFlagOpen(!flagOpen)}
                        disabled={flagSubmit}
                        sx={{
                            textTransform: 'none', fontWeight: 600, fontSize: '0.8rem',
                            borderColor: PALETTE.warning, color: PALETTE.warning,
                            '&:hover': { borderColor: '#B45309', bgcolor: PALETTE.warningBg },
                        }}
                    >
                        Flag Again
                    </Button>
                    <Button
                        size="small"
                        variant="contained"
                        startIcon={approvingSubmit ? <CircularProgress size={14} color="inherit" /> : <ThumbUpIcon sx={{ fontSize: 16 }} />}
                        onClick={handleApprove}
                        disabled={approvingSubmit}
                        sx={{
                            textTransform: 'none', fontWeight: 600, fontSize: '0.8rem',
                            bgcolor: PALETTE.success,
                            '&:hover': { bgcolor: '#047857' },
                        }}
                    >
                        Approve
                    </Button>
                </Box>
                {(flaggedNote || rerunCount > 0) && (
                    <Box sx={{ px: 1.5, pb: 1, pt: 0.5 }}>
                        {flaggedNote && (
                            <Alert severity="info" sx={{ py: 0, mb: 0.5, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                <strong>Your feedback:</strong> {flaggedNote}
                            </Alert>
                        )}
                        {rerunCount > 0 && (
                            <Alert severity="success" sx={{ py: 0, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                                Agent re-ran {rerunCount} time(s) with your feedback. Compare the results below to verify corrections were applied.
                            </Alert>
                        )}
                    </Box>
                )}
                <Collapse in={flagOpen}>
                    <Box sx={{ p: 1.5, display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                        <TextField
                            fullWidth multiline minRows={1} maxRows={4} size="small"
                            placeholder="Describe what still needs correction..."
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && note.trim()) { e.preventDefault(); handleFlag(); } }}
                            sx={{ '& .MuiOutlinedInput-root': { fontSize: '0.85rem' } }}
                        />
                        <Tooltip title="Submit feedback & re-analyze again">
                            <span>
                                <IconButton
                                    onClick={handleFlag}
                                    disabled={!note.trim() || flagSubmit}
                                    sx={{
                                        bgcolor: PALETTE.warning, color: '#fff',
                                        '&:hover': { bgcolor: '#B45309' },
                                        '&.Mui-disabled': { bgcolor: PALETTE.bgAlt },
                                    }}
                                >
                                    {flagSubmit ? <CircularProgress size={18} color="inherit" /> : <SendIcon sx={{ fontSize: 18 }} />}
                                </IconButton>
                            </span>
                        </Tooltip>
                        <IconButton size="small" onClick={() => { setFlagOpen(false); setNote(''); }}>
                            <CloseIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                    </Box>
                </Collapse>
            </Paper>
        );
    }

    return (
        <Paper elevation={0} sx={{
            mb: 2, border: `1px solid ${PALETTE.border}`,
            borderRadius: 2, overflow: 'hidden',
        }}>
            <Box sx={{
                p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5,
                bgcolor: PALETTE.bgAlt, flexWrap: 'wrap',
            }}>
                <RateReviewIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                <Typography variant="body2" fontWeight={600} sx={{ color: PALETTE.navy, flex: 1, minWidth: 120 }}>
                    Review Required
                </Typography>
                {onOpenModal && (
                    <Tooltip title="Open detailed review modal">
                        <Button
                            size="small"
                            onClick={onOpenModal}
                            sx={{ textTransform: 'none', color: PALETTE.slate, fontWeight: 600, minWidth: 'auto', fontSize: '0.8rem' }}
                        >
                            Details
                        </Button>
                    </Tooltip>
                )}
                <Button
                    size="small"
                    variant="outlined"
                    startIcon={flagSubmit ? <CircularProgress size={14} color="inherit" /> : <FlagIcon sx={{ fontSize: 16 }} />}
                    onClick={() => setFlagOpen(!flagOpen)}
                    disabled={flagSubmit}
                    sx={{
                        textTransform: 'none', fontWeight: 600, fontSize: '0.8rem',
                        borderColor: PALETTE.warning, color: PALETTE.warning,
                        '&:hover': { borderColor: '#B45309', bgcolor: PALETTE.warningBg },
                    }}
                >
                    Flag
                </Button>
                <Button
                    size="small"
                    variant="contained"
                    startIcon={approvingSubmit ? <CircularProgress size={14} color="inherit" /> : <ThumbUpIcon sx={{ fontSize: 16 }} />}
                    onClick={handleApprove}
                    disabled={approvingSubmit || rerunning}
                    sx={{
                        textTransform: 'none', fontWeight: 600, fontSize: '0.8rem',
                        bgcolor: PALETTE.success,
                        '&:hover': { bgcolor: '#047857' },
                    }}
                >
                    Approve
                </Button>
            </Box>
            <Collapse in={flagOpen}>
                <Box sx={{ p: 1.5, display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                    <TextField
                        fullWidth multiline minRows={1} maxRows={4} size="small"
                        placeholder="Describe what needs correction..."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && note.trim()) { e.preventDefault(); handleFlag(); } }}
                        sx={{ '& .MuiOutlinedInput-root': { fontSize: '0.85rem' } }}
                    />
                    <Tooltip title="Submit feedback & re-analyze">
                        <span>
                            <IconButton
                                onClick={handleFlag}
                                disabled={!note.trim() || flagSubmit}
                                sx={{
                                    bgcolor: PALETTE.warning, color: '#fff',
                                    '&:hover': { bgcolor: '#B45309' },
                                    '&.Mui-disabled': { bgcolor: PALETTE.bgAlt },
                                }}
                            >
                                {flagSubmit ? <CircularProgress size={18} color="inherit" /> : <SendIcon sx={{ fontSize: 18 }} />}
                            </IconButton>
                        </span>
                    </Tooltip>
                    <IconButton size="small" onClick={() => { setFlagOpen(false); setNote(''); }}>
                        <CloseIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                </Box>
            </Collapse>
        </Paper>
    );
}
