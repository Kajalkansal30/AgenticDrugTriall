import React, { useState } from 'react';
import { Paper, Box, Typography, Collapse, IconButton } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PALETTE from '../constants/colors';

export default function AgentExplainer({ title = 'What does this page show?', children }) {
    const [open, setOpen] = useState(true);

    return (
        <Paper
            elevation={0}
            sx={{
                mb: 2,
                border: `1px solid ${PALETTE.infoBorder}`,
                borderRadius: 2,
                bgcolor: PALETTE.infoBg,
                overflow: 'hidden',
            }}
        >
            <Box
                onClick={() => setOpen(!open)}
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    px: 2,
                    py: 1.25,
                    cursor: 'pointer',
                    '&:hover': { bgcolor: 'rgba(2,132,199,0.06)' },
                    transition: 'background 0.15s',
                }}
            >
                <InfoOutlinedIcon sx={{ color: PALETTE.info, fontSize: 20 }} />
                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, flex: 1 }}>
                    {title}
                </Typography>
                <IconButton size="small" sx={{ p: 0.25 }}>
                    <ExpandMoreIcon
                        sx={{
                            fontSize: 20,
                            color: PALETTE.slateMuted,
                            transform: open ? 'rotate(180deg)' : 'rotate(0)',
                            transition: '0.2s',
                        }}
                    />
                </IconButton>
            </Box>
            <Collapse in={open}>
                <Box sx={{ px: 2, pb: 1.5 }}>
                    <Typography variant="body2" sx={{ color: PALETTE.slate, lineHeight: 1.7, fontSize: '0.84rem' }}>
                        {children}
                    </Typography>
                </Box>
            </Collapse>
        </Paper>
    );
}
