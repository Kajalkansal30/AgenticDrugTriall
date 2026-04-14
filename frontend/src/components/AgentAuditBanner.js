import React from 'react';
import { Box, Typography, Chip, Collapse } from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import ReplayIcon from '@mui/icons-material/Replay';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import FlagIcon from '@mui/icons-material/Flag';
import FeedbackIcon from '@mui/icons-material/Feedback';
import PALETTE from '../constants/colors';

export default function AgentAuditBanner({ agentName, rerunCount = 0, feedbackLog = [], gatesHistory = [] }) {
    const agentGates = gatesHistory.filter(g => g.agent_name === agentName);
    const agentFeedback = feedbackLog.filter(f => f.to_agent === agentName || f.target_agent === agentName);

    const hasContent = rerunCount > 0 || agentGates.length > 0 || agentFeedback.length > 0;
    if (!hasContent) return null;

    return (
        <Collapse in={hasContent}>
            <Box sx={{
                mb: 2, p: 1.5, borderRadius: 2,
                bgcolor: PALETTE.bgAlt, border: `1px solid ${PALETTE.border}`,
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: agentGates.length > 0 || agentFeedback.length > 0 ? 1 : 0 }}>
                    <HistoryIcon sx={{ fontSize: 16, color: PALETTE.slate }} />
                    <Typography variant="caption" fontWeight={700} sx={{ color: PALETTE.slate, letterSpacing: 0.3 }}>
                        AUDIT TRAIL
                    </Typography>
                    {rerunCount > 0 && (
                        <Chip
                            icon={<ReplayIcon sx={{ fontSize: 12 }} />}
                            label={`Re-run ${rerunCount} time${rerunCount > 1 ? 's' : ''}`}
                            size="small"
                            sx={{
                                height: 20, fontSize: '0.65rem', fontWeight: 600,
                                bgcolor: PALETTE.warningBg, color: PALETTE.warning,
                                '& .MuiChip-icon': { color: PALETTE.warning },
                            }}
                        />
                    )}
                </Box>

                {agentGates.map((gate, i) => (
                    <Box key={gate.id || i} sx={{
                        display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.5,
                        borderTop: i > 0 ? `1px solid ${PALETTE.borderLight}` : 'none',
                    }}>
                        {gate.status === 'approved' ? (
                            <CheckCircleOutlineIcon sx={{ fontSize: 14, color: PALETTE.success, mt: 0.3 }} />
                        ) : (
                            <FlagIcon sx={{ fontSize: 14, color: PALETTE.warning, mt: 0.3 }} />
                        )}
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="caption" sx={{ color: PALETTE.navy, fontWeight: 600 }}>
                                {gate.status === 'approved' ? 'Approved' : 'Flagged'}
                                {gate.resolved_by ? ` by ${gate.resolved_by}` : ''}
                                {gate.resolved_at ? ` on ${new Date(gate.resolved_at).toLocaleDateString()}` : ''}
                            </Typography>
                            {gate.resolution_note && gate.resolution_note !== 'Approved by user' && (
                                <Typography variant="caption" sx={{ display: 'block', color: PALETTE.slate, fontStyle: 'italic', mt: 0.25 }}>
                                    "{gate.resolution_note}"
                                </Typography>
                            )}
                        </Box>
                        {gate.confidence != null && (
                            <Chip
                                label={`${(gate.confidence * 100).toFixed(0)}%`}
                                size="small"
                                sx={{
                                    height: 18, fontSize: '0.6rem', fontWeight: 700,
                                    bgcolor: gate.confidence > 0.8 ? PALETTE.successBg : PALETTE.warningBg,
                                    color: gate.confidence > 0.8 ? PALETTE.success : PALETTE.warning,
                                }}
                            />
                        )}
                    </Box>
                ))}

                {agentFeedback.map((fb, i) => (
                    <Box key={i} sx={{
                        display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.5,
                        borderTop: (agentGates.length > 0 || i > 0) ? `1px solid ${PALETTE.borderLight}` : 'none',
                    }}>
                        <FeedbackIcon sx={{ fontSize: 14, color: PALETTE.info, mt: 0.3 }} />
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="caption" sx={{ color: PALETTE.navy, fontWeight: 600 }}>
                                Feedback from {fb.from_agent || 'agent'}
                            </Typography>
                            {(fb.issues || []).length > 0 && (
                                <Typography variant="caption" sx={{ display: 'block', color: PALETTE.slate, mt: 0.25 }}>
                                    {fb.issues.join('; ')}
                                </Typography>
                            )}
                            {fb.suggested_fix && (
                                <Typography variant="caption" sx={{ display: 'block', color: PALETTE.teal, mt: 0.25 }}>
                                    Fix: {fb.suggested_fix}
                                </Typography>
                            )}
                        </Box>
                        {fb.severity && (
                            <Chip
                                label={fb.severity}
                                size="small"
                                sx={{
                                    height: 18, fontSize: '0.6rem', fontWeight: 700,
                                    bgcolor: fb.severity === 'high' ? PALETTE.errorBg : fb.severity === 'medium' ? PALETTE.warningBg : PALETTE.infoBg,
                                    color: fb.severity === 'high' ? PALETTE.error : fb.severity === 'medium' ? PALETTE.warning : PALETTE.info,
                                }}
                            />
                        )}
                    </Box>
                ))}
            </Box>
        </Collapse>
    );
}
