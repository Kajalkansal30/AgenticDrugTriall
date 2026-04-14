import React, { useState, useEffect, useMemo } from 'react';
import { Routes, Route, useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import {
    Box, Drawer, List, ListItemButton, ListItemIcon, ListItemText,
    Typography, Divider, Avatar, CircularProgress, Tooltip,
} from '@mui/material';
import ScienceIcon from '@mui/icons-material/Science';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ExitToAppIcon from '@mui/icons-material/ExitToApp';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DescriptionIcon from '@mui/icons-material/Description';
import AssignmentIcon from '@mui/icons-material/Assignment';
import BiotechIcon from '@mui/icons-material/Biotech';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import PersonIcon from '@mui/icons-material/Person';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import GroupsIcon from '@mui/icons-material/Groups';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import GavelIcon from '@mui/icons-material/Gavel';
import SupervisorAccountIcon from '@mui/icons-material/SupervisorAccount';
import FolderSpecialIcon from '@mui/icons-material/FolderSpecial';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import StorefrontIcon from '@mui/icons-material/Storefront';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ErrorIcon from '@mui/icons-material/Error';
import axios from 'axios';
import PALETTE from '../constants/colors';
import { API_BASE_URL, API } from '../config/api';
import useTrialPolling from '../hooks/useTrialPolling';
import TrialChatWidget from '../components/TrialChatWidget';
import NotFound from '../components/NotFound';
import UserMyTrials from '../pages/user/UserMyTrials';
import UserTrialFlow from '../pages/user/UserTrialFlow';
import UserFDAPage from '../pages/user/UserFDAPage';
import UserCriteriaPage from '../pages/user/UserCriteriaPage';
import UserInSilicoPage from '../pages/user/UserInSilicoPage';
import UserSitesPage from '../pages/user/UserSitesPage';
import UserScreeningPage from '../pages/user/UserScreeningPage';
import UserEnrollmentPage from '../pages/user/UserEnrollmentPage';
import UserSafetyPage from '../pages/user/UserSafetyPage';
import UserRecruitmentPage from '../pages/user/UserRecruitmentPage';
import UserDataQualityPage from '../pages/user/UserDataQualityPage';
import UserDSMBPage from '../pages/user/UserDSMBPage';
import UserRegulatoryPage from '../pages/user/UserRegulatoryPage';
import UserTMFPage from '../pages/user/UserTMFPage';
import UserAnalyticsPage from '../pages/user/UserAnalyticsPage';
import UserPostMarketPage from '../pages/user/UserPostMarketPage';

const DRAWER_WIDTH = 250;

const ALL_AGENT_META = {
    fda_extractor:      { key: 'fda',          label: 'FDA Forms',          icon: <DescriptionIcon /> },
    protocol_designer:  { key: 'criteria',     label: 'Criteria',           icon: <AssignmentIcon /> },
    insilico_agent:     { key: 'insilico',     label: 'In-Silico',          icon: <BiotechIcon /> },
    site_selector:      { key: 'sites',        label: 'Site Selection',     icon: <LocationOnIcon /> },
    patient_matcher:    { key: 'screening',    label: 'Screening',          icon: <PersonIcon /> },
    safety_monitor:     { key: 'safety',       label: 'Safety',             icon: <HealthAndSafetyIcon /> },
    enrollment_agent:   { key: 'enrollment',   label: 'Enrollment',         icon: <HowToRegIcon /> },
    recruitment_agent:  { key: 'recruitment',  label: 'Recruitment',        icon: <GroupsIcon /> },
    data_quality_agent: { key: 'data-quality', label: 'Data Quality',       icon: <FactCheckIcon /> },
    dsmb_agent:         { key: 'dsmb',         label: 'DSMB',               icon: <SupervisorAccountIcon /> },
    regulatory_agent:   { key: 'regulatory',   label: 'Regulatory',         icon: <GavelIcon /> },
    tmf_agent:          { key: 'tmf',          label: 'TMF',                icon: <FolderSpecialIcon /> },
    postmarket_agent:   { key: 'postmarket',   label: 'Post-Market',        icon: <StorefrontIcon /> },
    analytics_agent:    { key: 'analytics',    label: 'Analytics',          icon: <AnalyticsIcon /> },
};

const PHASE_PIPELINES = {
    PHASE_I: [
        'fda_extractor', 'protocol_designer', 'insilico_agent', 'site_selector',
        'patient_matcher', 'safety_monitor', 'enrollment_agent', 'recruitment_agent',
        'data_quality_agent', 'regulatory_agent', 'analytics_agent',
    ],
    PHASE_II: [
        'fda_extractor', 'protocol_designer', 'insilico_agent', 'site_selector',
        'patient_matcher', 'safety_monitor', 'enrollment_agent', 'recruitment_agent',
        'data_quality_agent', 'dsmb_agent', 'regulatory_agent', 'tmf_agent', 'analytics_agent',
    ],
    PHASE_III: [
        'fda_extractor', 'protocol_designer', 'insilico_agent', 'site_selector',
        'patient_matcher', 'safety_monitor', 'enrollment_agent', 'recruitment_agent',
        'data_quality_agent', 'dsmb_agent', 'regulatory_agent', 'tmf_agent',
        'postmarket_agent', 'analytics_agent',
    ],
};

const DEFAULT_PIPELINE = PHASE_PIPELINES.PHASE_I;

const PARALLEL_AGENT_GROUPS = new Set(['insilico_agent', 'site_selector']);

function getNavItemsForPhase(phase) {
    const phaseKey = (phase || '').toUpperCase().replace(/\s+/g, '_');
    const agents = PHASE_PIPELINES[phaseKey] || DEFAULT_PIPELINE;
    const seen = new Set();
    return agents
        .map(agent => {
            const meta = ALL_AGENT_META[agent];
            if (!meta || seen.has(meta.key)) return null;
            seen.add(meta.key);
            return { ...meta, agent, isParallel: PARALLEL_AGENT_GROUPS.has(agent) };
        })
        .filter(Boolean);
}

function TrialRedirect() {
    const { trialId } = useParams();
    const [target, setTarget] = useState(null);

    useEffect(() => {
        const token = localStorage.getItem('agentictrial_token');
        axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers: { Authorization: `Bearer ${token}` } })
            .then((r) => {
                const completed = r.data?.completed_agents || [];
                const phase = r.data?.phase || 'PHASE_I';
                const navItems = getNavItemsForPhase(phase);
                for (const item of navItems) {
                    if (!completed.includes(item.agent)) {
                        setTarget(item.key);
                        return;
                    }
                }
                setTarget('fda');
            })
            .catch(() => setTarget('fda'));
    }, [trialId]);

    if (!target) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress sx={{ color: PALETTE.teal }} /></Box>;
    return <Navigate to={`/user/trial/${trialId}/${target}`} replace />;
}

function TrialSidebar({ trialId }) {
    const navigate = useNavigate();
    const location = useLocation();

    const { completedAgents, runningAgents, pendingGates, pipelineState } = useTrialPolling(trialId);
    const phase = pipelineState?.phase || 'PHASE_I';
    const protocolTitle = pipelineState?.protocol_title || pipelineState?.drug_name || '';
    const trialTitle = protocolTitle || trialId;

    const navItems = useMemo(() => getNavItemsForPhase(phase), [phase]);

    const getStatusIcon = (agent) => {
        if (completedAgents.includes(agent)) {
            const hasGate = pendingGates.some(g => g.agent_name === agent);
            if (hasGate) return (
                <Tooltip title="Needs your approval — click to review" arrow placement="right">
                    <ErrorIcon sx={{ fontSize: 16, color: PALETTE.gate }} />
                </Tooltip>
            );
            return (
                <Tooltip title="Completed" arrow placement="right">
                    <CheckCircleIcon sx={{ fontSize: 16, color: PALETTE.success }} />
                </Tooltip>
            );
        }
        if (runningAgents.includes(agent)) {
            return (
                <Tooltip title="Running — agent is processing" arrow placement="right">
                    <AutorenewIcon sx={{
                        fontSize: 16, color: PALETTE.teal,
                        animation: 'spin 2s linear infinite',
                        '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
                    }} />
                </Tooltip>
            );
        }
        return (
            <Tooltip title="Pending — waiting for earlier steps" arrow placement="right">
                <RadioButtonUncheckedIcon sx={{ fontSize: 16, color: PALETTE.slateMuted }} />
            </Tooltip>
        );
    };

    const currentPath = location.pathname.split('/').pop();

    return (
        <>
            <ListItemButton
                onClick={() => navigate('/user')}
                sx={{ borderRadius: 2, mb: 0.5, py: 0.8, color: PALETTE.slate, '&:hover': { color: PALETTE.teal } }}
            >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 36 }}><ArrowBackIcon fontSize="small" /></ListItemIcon>
                <ListItemText primary="My Trials" primaryTypographyProps={{ fontSize: '0.85rem' }} />
            </ListItemButton>

            <Box sx={{ px: 2, py: 1.5 }}>
                <Typography variant="caption" sx={{ color: PALETTE.slateMuted, fontSize: '0.65rem', letterSpacing: 1 }}>
                    TRIAL
                </Typography>
                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mt: 0.25 }} noWrap title={trialId}>
                    {trialTitle || trialId}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}>
                    {phase && (
                        <Typography component="span" variant="caption" sx={{
                            px: 0.75, py: 0.15, borderRadius: 1, fontSize: '0.6rem', fontWeight: 700,
                            bgcolor: PALETTE.infoBg, color: PALETTE.info,
                        }}>
                            {phase.replace(/_/g, ' ')}
                        </Typography>
                    )}
                    {protocolTitle && (
                        <Typography component="span" variant="caption" sx={{
                            color: PALETTE.slateMuted, fontSize: '0.6rem',
                        }} noWrap title={trialId}>
                            {trialId}
                        </Typography>
                    )}
                </Box>
            </Box>

            <Divider sx={{ mx: 2, mb: 1 }} />

            {navItems.map((item, idx) => {
                const active = currentPath === item.key;
                const isAgentDone = completedAgents.includes(item.agent);
                const isAgentRunning = runningAgents.includes(item.agent);
                const hasGate = pendingGates.some(g => g.agent_name === item.agent);
                const isSkipped = !isAgentDone && !isAgentRunning && !hasGate && navItems.slice(idx + 1).some(later => completedAgents.includes(later.agent));
                const isClickable = isAgentDone || isAgentRunning || hasGate || isSkipped;
                const isFirstParallel = item.isParallel && (idx === 0 || !navItems[idx - 1]?.isParallel);
                const isLastParallel = item.isParallel && (idx === navItems.length - 1 || !navItems[idx + 1]?.isParallel);
                return (
                    <React.Fragment key={item.key}>
                        {isFirstParallel && (
                            <Typography variant="caption" sx={{ pl: 1.5, pt: 0.5, pb: 0.25, display: 'block', fontSize: '0.6rem', color: PALETTE.slateMuted, fontWeight: 600, letterSpacing: 0.5 }}>
                                PARALLEL
                            </Typography>
                        )}
                        <ListItemButton
                            disabled={!isClickable}
                            onClick={() => {
                                if (!isClickable) return;
                                if (active) {
                                    navigate(`/user/trial/${trialId}/${item.key}`, { state: { ts: Date.now() } });
                                } else {
                                    navigate(`/user/trial/${trialId}/${item.key}`);
                                }
                            }}
                            sx={{
                                borderRadius: 2, mb: isLastParallel ? 0.25 : 0, py: 1,
                                bgcolor: active ? PALETTE.tealBg : 'transparent',
                                color: active ? PALETTE.teal : isClickable ? PALETTE.navy : PALETTE.slateMuted,
                                opacity: isClickable ? 1 : 0.5,
                                '&:hover': isClickable ? { bgcolor: active ? PALETTE.tealBg : '#F1F5F9' } : {},
                                '&.Mui-disabled': { opacity: 0.5 },
                                ...(item.isParallel ? { ml: 0.5, borderLeft: `2px solid ${PALETTE.tealBorder}`, borderRadius: '0 8px 8px 0' } : {}),
                            }}
                        >
                            <ListItemIcon sx={{ color: active ? PALETTE.teal : isClickable ? PALETTE.slate : PALETTE.slateMuted, minWidth: 36 }}>
                                {React.cloneElement(item.icon, { sx: { fontSize: 20 } })}
                            </ListItemIcon>
                            <ListItemText
                                primary={item.label}
                                primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: active ? 600 : 400 }}
                            />
                            {getStatusIcon(item.agent)}
                        </ListItemButton>
                    </React.Fragment>
                );
            })}

            <Divider sx={{ mx: 1, my: 1.5 }} />
            <Box sx={{ px: 1.5, pb: 0.5 }}>
                <Typography variant="caption" sx={{ color: PALETTE.slateMuted, fontSize: '0.6rem', fontWeight: 600, letterSpacing: 0.5, mb: 0.5, display: 'block' }}>
                    STATUS LEGEND
                </Typography>
                {[
                    { icon: <CheckCircleIcon sx={{ fontSize: 12, color: PALETTE.success }} />, text: 'Completed' },
                    { icon: <AutorenewIcon sx={{ fontSize: 12, color: PALETTE.teal }} />, text: 'Running' },
                    { icon: <ErrorIcon sx={{ fontSize: 12, color: PALETTE.gate || '#EF4444' }} />, text: 'Needs Approval' },
                    { icon: <RadioButtonUncheckedIcon sx={{ fontSize: 12, color: PALETTE.slateMuted }} />, text: 'Pending' },
                ].map((item, i) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.3 }}>
                        {item.icon}
                        <Typography variant="caption" sx={{ fontSize: '0.65rem', color: PALETTE.slate }}>{item.text}</Typography>
                    </Box>
                ))}
            </Box>
        </>
    );
}

export default function UserLayout() {
    const navigate = useNavigate();
    const location = useLocation();
    let user = {};
    try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }

    const handleLogout = () => {
        localStorage.removeItem('agentictrial_token');
        localStorage.removeItem('agentictrial_user');
        navigate('/login');
    };

    const trialMatch = location.pathname.match(/\/user\/trial\/([^/]+)/);
    const activeTrialId = trialMatch ? trialMatch[1] : null;
    const isTrialView = !!activeTrialId;
    const isDefaultView = !isTrialView;

    return (
        <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: '#F8FAFC' }}>
            <Drawer
                variant="permanent"
                sx={{
                    width: DRAWER_WIDTH,
                    flexShrink: 0,
                    '& .MuiDrawer-paper': {
                        width: DRAWER_WIDTH,
                        bgcolor: '#FFFFFF',
                        borderRight: `1px solid ${PALETTE.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                    },
                }}
            >
                <Box sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <ScienceIcon sx={{ fontSize: 28, color: PALETTE.teal }} />
                    <Box>
                        <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.2, color: PALETTE.navy }}>
                            AgenticTrial
                        </Typography>
                        <Typography variant="caption" sx={{ color: PALETTE.slate, fontSize: '0.7rem' }}>
                            Clinical Trial Portal
                        </Typography>
                    </Box>
                </Box>

                <Divider sx={{ mx: 2 }} />

                <List sx={{ px: 1.5, py: 1.5, flex: 1, overflow: 'auto' }}>
                    {isDefaultView ? (
                        <>
                            {[
                                { label: 'My Trials', icon: <FolderOpenIcon />, path: '/user' },
                                { label: 'New Trial', icon: <CloudUploadIcon />, path: '/user/new' },
                            ].map((item) => {
                                const active = location.pathname === item.path;
                                return (
                                    <ListItemButton
                                        key={item.path}
                                        onClick={() => navigate(item.path)}
                                        sx={{
                                            borderRadius: 2, mb: 0.5, py: 1.2,
                                            bgcolor: active ? PALETTE.tealBg : 'transparent',
                                            color: active ? PALETTE.teal : PALETTE.navy,
                                            '&:hover': { bgcolor: active ? PALETTE.tealBg : '#F1F5F9' },
                                        }}
                                    >
                                        <ListItemIcon sx={{ color: active ? PALETTE.teal : PALETTE.slate, minWidth: 40 }}>
                                            {item.icon}
                                        </ListItemIcon>
                                        <ListItemText
                                            primary={item.label}
                                            primaryTypographyProps={{ fontSize: '0.9rem', fontWeight: active ? 600 : 400 }}
                                        />
                                    </ListItemButton>
                                );
                            })}
                        </>
                    ) : (
                        <TrialSidebar trialId={activeTrialId} />
                    )}
                </List>

                <Divider sx={{ mx: 2 }} />

                <Box sx={{ p: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                        <Avatar sx={{ width: 36, height: 36, bgcolor: PALETTE.teal, fontSize: 15, fontWeight: 700 }}>
                            {user.fullName?.charAt(0) || 'U'}
                        </Avatar>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={600} noWrap sx={{ color: PALETTE.navy }}>
                                {user.fullName || 'User'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: PALETTE.slate }}>
                                {user.role || 'CRA'}
                            </Typography>
                        </Box>
                    </Box>
                    <ListItemButton
                        onClick={handleLogout}
                        sx={{ borderRadius: 2, py: 0.8, color: PALETTE.slate, '&:hover': { color: PALETTE.error } }}
                    >
                        <ListItemIcon sx={{ color: 'inherit', minWidth: 36 }}>
                            <ExitToAppIcon fontSize="small" />
                        </ListItemIcon>
                        <ListItemText primary="Logout" primaryTypographyProps={{ fontSize: '0.85rem' }} />
                    </ListItemButton>
                </Box>
            </Drawer>

            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <Box sx={{ flex: 1, overflow: 'auto', p: { xs: 2, md: 4 } }}>
                    <Routes>
                        <Route path="/" element={<UserMyTrials />} />
                        <Route path="/new" element={<UserTrialFlow />} />
                        <Route path="/trial/:trialId" element={<TrialRedirect />} />
                        <Route path="/trial/:trialId/fda" element={<UserFDAPage />} />
                        <Route path="/trial/:trialId/criteria" element={<UserCriteriaPage />} />
                        <Route path="/trial/:trialId/insilico" element={<UserInSilicoPage />} />
                        <Route path="/trial/:trialId/sites" element={<UserSitesPage />} />
                        <Route path="/trial/:trialId/screening" element={<UserScreeningPage />} />
                        <Route path="/trial/:trialId/enrollment" element={<UserEnrollmentPage />} />
                        <Route path="/trial/:trialId/safety" element={<UserSafetyPage />} />
                        <Route path="/trial/:trialId/recruitment" element={<UserRecruitmentPage />} />
                        <Route path="/trial/:trialId/data-quality" element={<UserDataQualityPage />} />
                        <Route path="/trial/:trialId/dsmb" element={<UserDSMBPage />} />
                        <Route path="/trial/:trialId/regulatory" element={<UserRegulatoryPage />} />
                        <Route path="/trial/:trialId/tmf" element={<UserTMFPage />} />
                        <Route path="/trial/:trialId/analytics" element={<UserAnalyticsPage />} />
                        <Route path="/trial/:trialId/postmarket" element={<UserPostMarketPage />} />
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                </Box>
            </Box>

            <TrialChatWidget />
        </Box>
    );
}
