import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, LinearProgress, Typography, Paper, Chip, Alert } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import PALETTE from '../constants/colors';
import { USER_PAGES_ORDER, AGENT_LABELS } from '../hooks/useAutoAdvance';

const PAGE_AGENTS = {
    fda: 'fda_extractor',
    criteria: 'protocol_designer',
    insilico: 'insilico_agent',
    sites: 'site_selector',
    screening: 'patient_matcher',
    enrollment: 'enrollment_agent',
    safety: 'safety_monitor',
};

const PAGE_LABELS = {
    fda: 'FDA Forms',
    criteria: 'Criteria',
    insilico: 'In-Silico',
    sites: 'Sites',
    screening: 'Screening',
    enrollment: 'Enrollment',
    safety: 'Safety',
};

export default function UserFlowNav({ trialId, currentPage, completedAgents = [], isComplete, isLastPage, nextPagePath }) {
    const navigate = useNavigate();
    const currentIdx = USER_PAGES_ORDER.indexOf(currentPage);
    const prevPage = currentIdx > 0 ? USER_PAGES_ORDER[currentIdx - 1] : null;

    const totalSteps = USER_PAGES_ORDER.length;
    const completedSteps = USER_PAGES_ORDER.filter(
        (p) => completedAgents.includes(PAGE_AGENTS[p])
    ).length;
    const progress = Math.round((completedSteps / totalSteps) * 100);

    return (
        <Paper sx={{ p: 2, mt: 3, borderRadius: 2, border: `1px solid ${PALETTE.border}` }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                {USER_PAGES_ORDER.map((page, i) => {
                    const agent = PAGE_AGENTS[page];
                    const done = completedAgents.includes(agent);
                    const isCurrent = page === currentPage;
                    return (
                        <Box
                            key={page}
                            onClick={() => {
                                if (done || isCurrent) navigate(`/user/trial/${trialId}/${page}`);
                            }}
                            sx={{
                                flex: 1, textAlign: 'center', cursor: done || isCurrent ? 'pointer' : 'default',
                                opacity: done || isCurrent ? 1 : 0.4,
                            }}
                        >
                            <Box sx={{
                                height: 4, borderRadius: 2, mb: 0.5,
                                bgcolor: done ? PALETTE.success : isCurrent ? PALETTE.teal : PALETTE.border,
                            }} />
                            <Typography variant="caption" sx={{
                                fontSize: '0.6rem',
                                fontWeight: isCurrent ? 700 : 400,
                                color: isCurrent ? PALETTE.teal : done ? PALETTE.success : PALETTE.slateMuted,
                            }}>
                                {PAGE_LABELS[page]}
                            </Typography>
                        </Box>
                    );
                })}
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                    {prevPage && (
                        <Button
                            size="small"
                            startIcon={<ArrowBackIcon />}
                            onClick={() => navigate(`/user/trial/${trialId}/${prevPage}`)}
                            sx={{ textTransform: 'none', color: PALETTE.slate }}
                        >
                            {PAGE_LABELS[prevPage]}
                        </Button>
                    )}
                </Box>

                <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                    {completedSteps}/{totalSteps} steps
                </Typography>

                <Box>
                    {isComplete && !isLastPage && nextPagePath && (
                        <Button
                            size="small"
                            variant="contained"
                            endIcon={<ArrowForwardIcon />}
                            onClick={() => navigate(nextPagePath)}
                            sx={{
                                bgcolor: PALETTE.teal,
                                '&:hover': { bgcolor: PALETTE.tealLight },
                                textTransform: 'none',
                                fontWeight: 600,
                            }}
                        >
                            Continue
                        </Button>
                    )}
                    {isComplete && isLastPage && (
                        <Chip
                            icon={<CheckCircleIcon sx={{ fontSize: 16 }} />}
                            label="All Steps Complete"
                            sx={{ bgcolor: PALETTE.successBg, color: PALETTE.success, fontWeight: 700 }}
                        />
                    )}
                </Box>
            </Box>
        </Paper>
    );
}
