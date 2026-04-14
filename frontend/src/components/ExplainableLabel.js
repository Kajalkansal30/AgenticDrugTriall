import React from 'react';
import { Tooltip, Typography, Box } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import GLOSSARY from '../constants/glossary';

export default function ExplainableLabel({ term, children, variant = 'body2', sx = {} }) {
    const key = Object.keys(GLOSSARY).find((k) => k.toLowerCase() === term?.toLowerCase());
    const entry = key ? GLOSSARY[key] : null;

    if (!entry) {
        return <Typography component="span" variant={variant} sx={sx}>{children || term}</Typography>;
    }

    const tooltipContent = (
        <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5, color: '#14B8A6' }}>
                {entry.term}
            </Typography>
            <Typography variant="body2" sx={{ mb: 1, lineHeight: 1.6, opacity: 0.95 }}>
                {entry.definition}
            </Typography>
            {entry.ref && (
                <Typography variant="caption" sx={{ opacity: 0.7, fontStyle: 'italic', display: 'block', borderTop: '1px solid rgba(255,255,255,0.15)', pt: 0.5, mt: 0.5 }}>
                    {entry.ref}
                </Typography>
            )}
        </Box>
    );

    return (
        <Tooltip title={tooltipContent} placement="top" arrow>
            <Typography
                component="span"
                variant={variant}
                sx={{
                    cursor: 'help',
                    borderBottom: '1px dashed #94A3B8',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.3,
                    '&:hover': { borderBottomColor: '#0D9488', color: '#0D9488' },
                    transition: 'all 0.15s',
                    ...sx,
                }}
            >
                {children || term}
                <InfoOutlinedIcon sx={{ fontSize: 14, opacity: 0.5, ml: 0.2 }} />
            </Typography>
        </Tooltip>
    );
}
