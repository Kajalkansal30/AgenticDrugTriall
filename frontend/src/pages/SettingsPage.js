import React from 'react';
import { Paper, Typography, Box, Grid, Chip } from '@mui/material';
import PageShell from '../components/PageShell';
import ExplainableLabel from '../components/ExplainableLabel';
import PALETTE from '../constants/colors';

export default function SettingsPage() {
    const configs = [
        { label: 'LLM Model', value: 'qwen2.5:14b', term: 'LLM' },
        { label: 'Embedding Model', value: 'nomic-embed-text', term: 'RAG' },
        { label: 'Auto-Execute Threshold', value: '0.95', term: 'Confidence Score' },
        { label: 'Recommend Threshold', value: '0.75', term: 'Approval Gate' },
        { label: 'Safety Monitor Interval', value: '60s', term: 'Data Monitoring' },
        { label: 'Data Quality Interval', value: '30s', term: 'SDV' },
        { label: 'Data Standard', value: 'FHIR R4 + CDISC', term: 'FHIR' },
        { label: 'Compliance', value: '21 CFR Part 11, ICH-GCP', term: 'GCP' },
        { label: 'Audit Trail', value: 'ALCOA+ hash-chained', term: 'ALCOA+' },
        { label: 'PHI Protection', value: 'HIPAA Safe Harbor', term: 'HIPAA' },
    ];

    return (
        <PageShell title="Platform Settings" subtitle="Configuration for the agentic trial platform">
            <Grid container spacing={2.5}>
                <Grid item xs={12} md={8}>
                    <Paper sx={{ p: 3 }}>
                        <Typography variant="subtitle2" fontWeight={700} mb={2}>System Configuration</Typography>
                        {configs.map((c, i) => (
                            <Box key={i} sx={{ display: 'flex', alignItems: 'center', py: 1.5, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                <ExplainableLabel term={c.term} variant="body2" sx={{ fontWeight: 600, minWidth: 200 }}>
                                    {c.label}
                                </ExplainableLabel>
                                <Box sx={{ flex: 1 }} />
                                <Chip label={c.value} size="small" sx={{ bgcolor: PALETTE.bgAlt, fontWeight: 500 }} />
                            </Box>
                        ))}
                    </Paper>
                </Grid>
                <Grid item xs={12} md={4}>
                    <Paper sx={{ p: 3 }}>
                        <Typography variant="subtitle2" fontWeight={700} mb={2}>Port Configuration</Typography>
                        {[
                            { service: 'Frontend', port: 3200 },
                            { service: 'Node Backend', port: 4500 },
                            { service: 'Python Backend', port: 8301 },
                            { service: 'Redis', port: 6385 },
                            { service: 'Qdrant', port: 6340 },
                            { service: 'Neo4j', port: 7480 },
                        ].map((s, i) => (
                            <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.8, borderBottom: `1px solid ${PALETTE.borderLight}` }}>
                                <Typography variant="body2">{s.service}</Typography>
                                <Typography variant="body2" fontWeight={700} fontFamily="monospace">{s.port}</Typography>
                            </Box>
                        ))}
                    </Paper>
                </Grid>
            </Grid>
        </PageShell>
    );
}
