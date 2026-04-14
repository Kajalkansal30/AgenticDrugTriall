import React from 'react';
import { Paper, Box, Typography, Chip, Collapse } from '@mui/material';
import PsychologyIcon from '@mui/icons-material/Psychology';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PALETTE from '../constants/colors';

export default function AgentReasoningCard({ agentName, reasoning, action, duration, expanded = false }) {
    const [open, setOpen] = React.useState(expanded);

    const actionColors = {
        auto_execute: { bg: PALETTE.successBg, color: PALETTE.success, label: 'Auto-Executed' },
        recommend: { bg: PALETTE.warningBg, color: PALETTE.warning, label: 'Needs Approval' },
        escalate: { bg: PALETTE.errorBg, color: PALETTE.error, label: 'Escalated' },
        defer: { bg: PALETTE.bgAlt, color: PALETTE.slate, label: 'Deferred' },
    };

    const ac = actionColors[action] || actionColors.defer;

    return (
        <Paper sx={{ overflow: 'hidden', mb: 1.5 }}>
            <Box
                onClick={() => setOpen(!open)}
                sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 2, cursor: 'pointer', '&:hover': { bgcolor: PALETTE.bgAlt } }}
            >
                <PsychologyIcon sx={{ color: PALETTE.agent, fontSize: 24 }} />
                <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>Agent Reasoning</Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                        <Chip label={ac.label} size="small" sx={{ bgcolor: ac.bg, color: ac.color, height: 20, fontSize: '0.7rem', fontWeight: 700 }} />
                        {duration && <Typography variant="caption" color="text.secondary">{duration}ms</Typography>}
                    </Box>
                </Box>
                <ExpandMoreIcon sx={{ transform: open ? 'rotate(180deg)' : 'rotate(0)', transition: '0.2s', color: PALETTE.slateMuted }} />
            </Box>
            <Collapse in={open}>
                <Box sx={{ px: 2, pb: 2, borderTop: `1px solid ${PALETTE.border}` }}>
                    <Typography variant="body2" sx={{ fontSize: '0.8125rem', whiteSpace: 'pre-wrap', color: PALETTE.navyLight, bgcolor: PALETTE.bgAlt, p: 1.5, borderRadius: 1, mt: 1 }}>
                        {reasoning || 'No reasoning available'}
                    </Typography>
                </Box>
            </Collapse>
        </Paper>
    );
}
