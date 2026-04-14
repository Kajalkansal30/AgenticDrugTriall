import React from 'react';
import { Box, Typography, Paper, Chip, Avatar } from '@mui/material';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import PALETTE from '../constants/colors';

const AGENT_COLORS = {
    protocol_designer: '#6366F1',
    site_selector: '#8B5CF6',
    patient_matcher: '#0D9488',
    enrollment_agent: '#0284C7',
    data_quality_agent: '#D97706',
    safety_monitor: '#E11D48',
    dsmb_agent: '#9333EA',
    regulatory_agent: '#4F46E5',
    tmf_agent: '#64748B',
    postmarket_agent: '#DC2626',
    analytics_agent: '#059669',
    governance_agent: '#7C3AED',
    orchestrator: PALETTE.navy,
};

export default function AgentActivityFeed({ events = [], maxItems = 20 }) {
    const displayEvents = events.slice(0, maxItems);

    return (
        <Paper sx={{ p: 0, overflow: 'hidden' }}>
            <Box sx={{ px: 2, py: 1.5, bgcolor: PALETTE.navy, display: 'flex', alignItems: 'center', gap: 1 }}>
                <SmartToyIcon sx={{ color: PALETTE.teal, fontSize: 20 }} />
                <Typography variant="subtitle2" sx={{ color: '#fff', fontWeight: 700 }}>Live Agent Activity</Typography>
                <Box sx={{ flex: 1 }} />
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: events.length > 0 ? '#22C55E' : '#94A3B8', animation: events.length > 0 ? 'pulse-teal 2s infinite' : 'none' }} />
            </Box>
            <Box sx={{ maxHeight: 400, overflow: 'auto', p: 1 }}>
                {displayEvents.length === 0 ? (
                    <Box sx={{ p: 3, textAlign: 'center' }}>
                        <Typography color="text.secondary" variant="body2">Waiting for agent activity...</Typography>
                    </Box>
                ) : (
                    displayEvents.map((evt, i) => (
                        <Box key={i} sx={{ display: 'flex', gap: 1.5, p: 1, borderRadius: 1, '&:hover': { bgcolor: PALETTE.bgAlt }, transition: '0.15s' }}>
                            <Avatar sx={{ width: 28, height: 28, bgcolor: AGENT_COLORS[evt.agent] || PALETTE.agent, fontSize: 11, fontWeight: 700 }}>
                                {(evt.agent || '?')[0].toUpperCase()}
                            </Avatar>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <Typography variant="caption" fontWeight={700} sx={{ color: AGENT_COLORS[evt.agent] || PALETTE.agent }}>
                                        {(evt.agent || 'unknown').replace(/_/g, ' ')}
                                    </Typography>
                                    {evt.data?.confidence && (
                                        <Chip label={`${(evt.data.confidence * 100).toFixed(0)}%`} size="small"
                                            sx={{ height: 16, fontSize: '0.65rem', fontWeight: 700, bgcolor: evt.data.confidence >= 0.9 ? PALETTE.successBg : PALETTE.warningBg, color: evt.data.confidence >= 0.9 ? PALETTE.success : PALETTE.warning }} />
                                    )}
                                </Box>
                                <Typography variant="body2" sx={{ fontSize: '0.8125rem', color: PALETTE.navy }}>{evt.message}</Typography>
                                <Typography variant="caption" color="text.secondary">{new Date(evt.timestamp * 1000).toLocaleTimeString()}</Typography>
                            </Box>
                        </Box>
                    ))
                )}
            </Box>
        </Paper>
    );
}
