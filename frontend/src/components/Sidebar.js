import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    Drawer, List, ListItemButton, ListItemIcon, ListItemText, Box, Typography, Divider, Avatar, Chip,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import BugReportIcon from '@mui/icons-material/BugReport';
import GavelIcon from '@mui/icons-material/Gavel';
import SettingsIcon from '@mui/icons-material/Settings';
import ExitToAppIcon from '@mui/icons-material/ExitToApp';
import ScienceIcon from '@mui/icons-material/Science';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import ChecklistIcon from '@mui/icons-material/Checklist';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import BiotechIcon from '@mui/icons-material/Biotech';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import CampaignIcon from '@mui/icons-material/Campaign';
import AssessmentIcon from '@mui/icons-material/Assessment';
import FolderIcon from '@mui/icons-material/Folder';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PALETTE from '../constants/colors';

const DRAWER_WIDTH = 260;

const NAV_SECTIONS = [
    {
        label: 'Start',
        items: [
            { label: 'Dashboard', icon: <DashboardIcon />, path: '/' },
            { label: 'New Trial', icon: <CloudUploadIcon />, path: '/pipeline' },
        ],
    },
    {
        label: 'Trial Data',
        items: [
            { label: 'FDA Forms', icon: <PictureAsPdfIcon />, path: '/fda-forms' },
            { label: 'Criteria', icon: <ChecklistIcon />, path: '/criteria' },
            { label: 'In-Silico', icon: <BiotechIcon />, path: '/insilico' },
            { label: 'Site Selection', icon: <LocationOnIcon />, path: '/sites' },
            { label: 'Screening', icon: <PersonSearchIcon />, path: '/screening' },
        ],
    },
    {
        label: 'Operations',
        items: [
            { label: 'Enrollment', icon: <HowToRegIcon />, path: '/enrollment' },
            { label: 'Recruitment', icon: <CampaignIcon />, path: '/recruitment' },
            { label: 'Regulatory', icon: <GavelIcon />, path: '/regulatory' },
            { label: 'DSMB', icon: <AssessmentIcon />, path: '/dsmb' },
            { label: 'TMF', icon: <FolderIcon />, path: '/tmf' },
            { label: 'Analytics', icon: <AnalyticsIcon />, path: '/analytics' },
        ],
    },
    {
        label: 'Review',
        items: [
            { label: 'Approval Gates', icon: <FactCheckIcon />, path: '/approvals', badge: true },
            { label: 'Safety Monitor', icon: <HealthAndSafetyIcon />, path: '/safety' },
            { label: 'Data Quality', icon: <BugReportIcon />, path: '/data-quality' },
            { label: 'Monitoring', icon: <MonitorHeartIcon />, path: '/monitoring' },
        ],
    },
    {
        label: 'System',
        items: [
            { label: 'Audit Trail', icon: <GavelIcon />, path: '/audit' },
            { label: 'Settings', icon: <SettingsIcon />, path: '/settings' },
        ],
    },
];

export default function Sidebar() {
    const navigate = useNavigate();
    const location = useLocation();
    let user = {};
    try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }
    const [gateCount, setGateCount] = useState(0);

    useEffect(() => {
        const token = localStorage.getItem('agentictrial_token');
        if (token) {
            axios.get(`${API_BASE_URL}${API.gatesPending}`, { headers: { Authorization: `Bearer ${token}` } })
                .then((r) => setGateCount((r.data.gates || []).length))
                .catch(() => {});
        }
        const interval = setInterval(() => {
            const t = localStorage.getItem('agentictrial_token');
            if (t) {
                axios.get(`${API_BASE_URL}${API.gatesPending}`, { headers: { Authorization: `Bearer ${t}` } })
                    .then((r) => setGateCount((r.data.gates || []).length))
                    .catch(() => {});
            }
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    const handleLogout = () => {
        localStorage.removeItem('agentictrial_token');
        localStorage.removeItem('agentictrial_user');
        navigate('/login');
    };

    return (
        <Drawer
            variant="permanent"
            sx={{
                width: DRAWER_WIDTH,
                flexShrink: 0,
                '& .MuiDrawer-paper': {
                    width: DRAWER_WIDTH,
                    bgcolor: PALETTE.navy,
                    color: '#fff',
                    borderRight: 'none',
                    overflow: 'hidden',
                },
            }}
        >
            <Box sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <ScienceIcon sx={{ fontSize: 28, color: PALETTE.teal }} />
                <Box>
                    <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.2, letterSpacing: '-0.02em' }}>
                        AgenticTrial
                    </Typography>
                    <Typography variant="caption" sx={{ color: PALETTE.tealLight, fontSize: '0.7rem' }}>
                        Clinical Trial AI OS
                    </Typography>
                </Box>
            </Box>

            <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', mx: 2 }} />

            <List sx={{ px: 1, py: 1, flex: 1, overflowY: 'auto' }}>
                {NAV_SECTIONS.map((section, sIdx) => (
                    <React.Fragment key={section.label}>
                        {sIdx > 0 && <Divider sx={{ borderColor: 'rgba(255,255,255,0.06)', mx: 1.5, my: 0.5 }} />}
                        <Typography variant="overline" sx={{
                            px: 2, pt: sIdx === 0 ? 0.5 : 1, pb: 0.5,
                            color: 'rgba(255,255,255,0.35)', fontSize: '0.65rem',
                            fontWeight: 700, letterSpacing: '0.08em', display: 'block',
                        }}>
                            {section.label}
                        </Typography>
                        {section.items.map((item) => {
                            const active = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
                            return (
                                <ListItemButton
                                    key={item.path}
                                    onClick={() => navigate(item.path)}
                                    sx={{
                                        borderRadius: 2,
                                        mb: 0.3,
                                        mx: 0.5,
                                        py: 0.8,
                                        bgcolor: active ? 'rgba(13,148,136,0.15)' : 'transparent',
                                        color: active ? PALETTE.tealLight : 'rgba(255,255,255,0.7)',
                                        '&:hover': { bgcolor: 'rgba(255,255,255,0.06)', color: '#fff' },
                                    }}
                                >
                                    <ListItemIcon sx={{ color: active ? PALETTE.teal : 'rgba(255,255,255,0.4)', minWidth: 36 }}>
                                        {item.icon}
                                    </ListItemIcon>
                                    <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: active ? 600 : 400 }} />
                                    {item.badge && gateCount > 0 && (
                                        <Chip label={gateCount} size="small" sx={{ bgcolor: PALETTE.gate, color: '#fff', height: 20, fontSize: '0.7rem', fontWeight: 700 }} />
                                    )}
                                </ListItemButton>
                            );
                        })}
                    </React.Fragment>
                ))}
            </List>

            <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', mx: 2 }} />

            <Box sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                    <Avatar sx={{ width: 32, height: 32, bgcolor: PALETTE.teal, fontSize: 14, fontWeight: 700 }}>
                        {user.fullName?.charAt(0) || 'A'}
                    </Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>{user.fullName || 'Admin'}</Typography>
                        <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)' }}>{user.role || 'CRA'}</Typography>
                    </Box>
                </Box>
                <ListItemButton onClick={handleLogout} sx={{ borderRadius: 2, py: 0.5, color: 'rgba(255,255,255,0.5)', '&:hover': { color: '#fff' } }}>
                    <ListItemIcon sx={{ color: 'inherit', minWidth: 32 }}><ExitToAppIcon fontSize="small" /></ListItemIcon>
                    <ListItemText primary="Logout" primaryTypographyProps={{ fontSize: '0.8125rem' }} />
                </ListItemButton>
            </Box>
        </Drawer>
    );
}
