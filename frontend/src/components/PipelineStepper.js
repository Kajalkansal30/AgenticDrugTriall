import React from 'react';
import { Box, Typography, Chip, Tooltip } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import PauseCircleIcon from '@mui/icons-material/PauseCircle';
import ErrorIcon from '@mui/icons-material/Error';
import CallSplitIcon from '@mui/icons-material/CallSplit';
import CallMergeIcon from '@mui/icons-material/CallMerge';
import PALETTE from '../constants/colors';
import normalizePhase from '../utils/normalizePhase';

const PHASE_PIPELINES = {
    PHASE_I: [
        ['fda_extractor'],
        ['protocol_designer'],
        ['insilico_agent', 'site_selector'],
        ['patient_matcher'],
        ['safety_monitor'],
        ['enrollment_agent'],
        ['recruitment_agent'],
        ['data_quality_agent'],
        ['regulatory_agent'],
        ['analytics_agent'],
    ],
    PHASE_II: [
        ['fda_extractor'],
        ['protocol_designer'],
        ['insilico_agent', 'site_selector'],
        ['patient_matcher'],
        ['safety_monitor'],
        ['enrollment_agent'],
        ['recruitment_agent'],
        ['data_quality_agent'],
        ['dsmb_agent'],
        ['regulatory_agent'],
        ['tmf_agent'],
        ['analytics_agent'],
    ],
    PHASE_III: [
        ['fda_extractor'],
        ['protocol_designer'],
        ['insilico_agent', 'site_selector'],
        ['patient_matcher'],
        ['safety_monitor'],
        ['enrollment_agent'],
        ['recruitment_agent'],
        ['data_quality_agent'],
        ['dsmb_agent'],
        ['regulatory_agent'],
        ['tmf_agent'],
        ['postmarket_agent'],
        ['analytics_agent'],
    ],
    PHASE_IV: [
        ['fda_extractor'],
        ['protocol_designer'],
        ['insilico_agent'],
        ['postmarket_agent'],
        ['safety_monitor'],
        ['recruitment_agent'],
        ['analytics_agent'],
    ],
};

const AGENT_LABELS = {
    fda_extractor: 'FDA Extraction',
    protocol_designer: 'Protocol Design',
    insilico_agent: 'In-Silico Analysis',
    site_selector: 'Site Selection',
    patient_matcher: 'Patient Screening',
    safety_monitor: 'Safety Monitor',
    enrollment_agent: 'Enrollment',
    recruitment_agent: 'Recruitment',
    data_quality_agent: 'Data Quality',
    dsmb_agent: 'DSMB Review',
    regulatory_agent: 'Regulatory',
    tmf_agent: 'Trial Master File',
    postmarket_agent: 'Post-Market',
    analytics_agent: 'Analytics',
    governance_agent: 'Governance',
};

function StepChip({ agentKey, completed, active, gated, failed, rerunning }) {
    let icon = <RadioButtonUncheckedIcon sx={{ fontSize: 16 }} />;
    let color = PALETTE.slate;
    let bg = 'transparent';
    let borderColor = 'transparent';
    let tooltip = agentKey.replace(/_/g, ' ');

    if (rerunning) {
        icon = <HourglassEmptyIcon sx={{ fontSize: 16, color: PALETTE.warning, animation: 'spin 2s linear infinite', '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } } }} />;
        color = PALETTE.warning;
        bg = PALETTE.warningBg;
        borderColor = PALETTE.warning;
        tooltip += ' (re-running)';
    } else if (completed) {
        icon = <CheckCircleIcon sx={{ fontSize: 16, color: PALETTE.success }} />;
        color = PALETTE.success;
        bg = PALETTE.successBg;
    } else if (failed) {
        icon = <ErrorIcon sx={{ fontSize: 16, color: PALETTE.error }} />;
        color = PALETTE.error;
        bg = PALETTE.errorBg;
        tooltip += ' (failed)';
    } else if (gated) {
        icon = <PauseCircleIcon sx={{ fontSize: 16, color: PALETTE.gate }} />;
        color = PALETTE.gate;
        bg = PALETTE.gateBg;
        tooltip += ' (awaiting approval)';
    } else if (active) {
        icon = <HourglassEmptyIcon sx={{ fontSize: 16, color: PALETTE.teal }} />;
        color = PALETTE.teal;
        bg = PALETTE.tealBg;
        borderColor = PALETTE.teal;
        tooltip += ' (running)';
    }

    return (
        <Tooltip title={tooltip} arrow placement="top">
            <Chip
                icon={icon}
                label={AGENT_LABELS[agentKey] || agentKey}
                size="small"
                sx={{
                    bgcolor: bg, color, fontWeight: active || completed ? 700 : 400,
                    border: `1px solid ${borderColor}`, fontSize: '0.72rem',
                    height: 28,
                }}
            />
        </Tooltip>
    );
}

export default function PipelineStepper({ agentChain = [], currentAgent = '', pendingGate = null, pendingGates = [], failedAgents = [], rerunningAgents = [], phase = 'PHASE_I' }) {
    const normalizedPhase = normalizePhase(phase);
    const pipeline = PHASE_PIPELINES[normalizedPhase] || PHASE_PIPELINES.PHASE_I;

    const gatedAgents = pendingGates.length > 0
        ? pendingGates.map(g => g.agent_name)
        : (pendingGate ? [pendingGate.agent_name || pendingGate.agent] : []);

    return (
        <Box>
            {pipeline.map((stepGroup, i) => {
                const isParallel = stepGroup.length > 1;

                return (
                    <React.Fragment key={i}>
                        {isParallel ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, my: 0.5 }}>
                                <CallSplitIcon sx={{ fontSize: 14, color: PALETTE.slateMuted, transform: 'rotate(90deg)' }} />
                                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                                    {stepGroup.map((agentKey) => (
                                        <StepChip
                                            key={agentKey}
                                            agentKey={agentKey}
                                            completed={agentChain.includes(agentKey)}
                                            active={currentAgent === agentKey}
                                            gated={gatedAgents.includes(agentKey)}
                                            failed={failedAgents.includes(agentKey)}
                                            rerunning={rerunningAgents.includes(agentKey)}
                                        />
                                    ))}
                                </Box>
                                <CallMergeIcon sx={{ fontSize: 14, color: PALETTE.slateMuted, transform: 'rotate(90deg)' }} />
                            </Box>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, my: 0.5 }}>
                                {stepGroup.map((agentKey) => (
                                    <StepChip
                                        key={agentKey}
                                        agentKey={agentKey}
                                        completed={agentChain.includes(agentKey)}
                                        active={currentAgent === agentKey}
                                        gated={gatedAgents.includes(agentKey)}
                                        failed={failedAgents.includes(agentKey)}
                                        rerunning={rerunningAgents.includes(agentKey)}
                                    />
                                ))}
                            </Box>
                        )}

                        {i < pipeline.length - 1 && (
                            <Box sx={{ display: 'flex', justifyContent: 'flex-start', pl: isParallel ? 1.5 : 1 }}>
                                <Box sx={{
                                    width: 2, height: 12,
                                    bgcolor: stepGroup.every((a) => agentChain.includes(a)) ? PALETTE.success : PALETTE.border,
                                    borderRadius: 1,
                                }} />
                            </Box>
                        )}
                    </React.Fragment>
                );
            })}

            <Box sx={{ mt: 1.5 }}>
                <Typography variant="caption" color="text.secondary">
                    {agentChain.length} / {pipeline.flat().length} agents completed
                    {phase ? ` · ${phase.replace('_', ' ')}` : ' · Detecting phase...'}
                </Typography>
            </Box>
        </Box>
    );
}
