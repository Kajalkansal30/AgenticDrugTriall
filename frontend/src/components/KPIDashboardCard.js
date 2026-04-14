import React from 'react';
import { Paper, Box, Typography } from '@mui/material';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import ExplainableLabel from './ExplainableLabel';
import PALETTE from '../constants/colors';

export default function KPIDashboardCard({ title, value, unit, trend, trendLabel, glossaryTerm, icon, onClick }) {
    const isPositive = trend === 'up';

    return (
        <Paper sx={{ p: 2.5, cursor: onClick ? 'pointer' : 'default', transition: '0.15s', '&:hover': onClick ? { boxShadow: 3 } : {} }} onClick={onClick}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <Box>
                    {glossaryTerm ? (
                        <ExplainableLabel term={glossaryTerm} variant="caption" sx={{ color: PALETTE.slate, fontWeight: 600 }}>
                            {title}
                        </ExplainableLabel>
                    ) : (
                        <Typography variant="caption" sx={{ color: PALETTE.slate, fontWeight: 600 }}>{title}</Typography>
                    )}
                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 1 }}>
                        <Typography variant="h4" fontWeight={800} color="primary.main">{value}</Typography>
                        {unit && <Typography variant="body2" color="text.secondary">{unit}</Typography>}
                    </Box>
                </Box>
                {icon && <Box sx={{ color: PALETTE.teal, opacity: 0.3, fontSize: 40 }}>{icon}</Box>}
            </Box>
            {trendLabel && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1.5 }}>
                    {isPositive ? <TrendingUpIcon sx={{ fontSize: 16, color: PALETTE.success }} /> : <TrendingDownIcon sx={{ fontSize: 16, color: PALETTE.error }} />}
                    <Typography variant="caption" sx={{ color: isPositive ? PALETTE.success : PALETTE.error, fontWeight: 600 }}>
                        {trendLabel}
                    </Typography>
                </Box>
            )}
        </Paper>
    );
}
