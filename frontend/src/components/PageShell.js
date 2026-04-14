import React from 'react';
import { Box, Typography, Breadcrumbs, Link as MuiLink } from '@mui/material';
import { Link } from 'react-router-dom';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';

export default function PageShell({ title, subtitle, breadcrumbs = [], actions, children }) {
    return (
        <Box>
            {breadcrumbs.length > 0 && (
                <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} sx={{ mb: 1 }}>
                    {breadcrumbs.map((bc, i) => (
                        bc.path ? (
                            <MuiLink key={i} component={Link} to={bc.path} underline="hover" color="text.secondary" fontSize="0.875rem">
                                {bc.label}
                            </MuiLink>
                        ) : (
                            <Typography key={i} color="text.primary" fontSize="0.875rem" fontWeight={600}>
                                {bc.label}
                            </Typography>
                        )
                    ))}
                </Breadcrumbs>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3 }}>
                <Box>
                    <Typography variant="h5" fontWeight={700} color="primary.main">{title}</Typography>
                    {subtitle && <Typography variant="body2" color="text.secondary" mt={0.5}>{subtitle}</Typography>}
                </Box>
                {actions && <Box sx={{ display: 'flex', gap: 1 }}>{actions}</Box>}
            </Box>
            {children}
        </Box>
    );
}
