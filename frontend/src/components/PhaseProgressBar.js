import React from 'react';
import { Box, Typography, LinearProgress, Chip } from '@mui/material';
import ExplainableLabel from './ExplainableLabel';
import PALETTE from '../constants/colors';

const PHASE_META = {
    'Phase I': { color: '#6366F1', progress: 25 },
    'Phase II': { color: '#0D9488', progress: 50 },
    'Phase III': { color: '#0284C7', progress: 75 },
    'Phase IV': { color: '#059669', progress: 100 },
};

export default function PhaseProgressBar({ phase = 'Phase II' }) {
    const meta = PHASE_META[phase] || PHASE_META['Phase II'];

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <ExplainableLabel term={phase}>
                <Chip label={phase} size="small" sx={{ bgcolor: meta.color, color: '#fff', fontWeight: 700 }} />
            </ExplainableLabel>
            <LinearProgress
                variant="determinate"
                value={meta.progress}
                sx={{ flex: 1, height: 8, borderRadius: 4, bgcolor: '#E2E8F0', '& .MuiLinearProgress-bar': { bgcolor: meta.color, borderRadius: 4 } }}
            />
            <Typography variant="caption" fontWeight={700} color="text.secondary">{meta.progress}%</Typography>
        </Box>
    );
}
