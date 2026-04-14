import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { CssBaseline, Box, Container } from '@mui/material';
import theme from './theme';

import Sidebar from './components/Sidebar';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import NotFound from './components/NotFound';
import TrialChatWidget from './components/TrialChatWidget';
import UserLayout from './layouts/UserLayout';
import LoginPage from './pages/LoginPage';
import AgentOSDashboard from './pages/AgentOSDashboard';
import TrialPipelinePage from './pages/TrialPipelinePage';
import TrialDetailPage from './pages/TrialDetailPage';
import FDAFormsPage from './pages/FDAFormsPage';
import ScreeningPage from './pages/ScreeningPage';
import MonitoringDashboard from './pages/MonitoringDashboard';
import ApprovalQueuePage from './pages/ApprovalQueuePage';
import SafetyMonitorPage from './pages/SafetyMonitorPage';
import DataQualityPage from './pages/DataQualityPage';
import AuditTrailPage from './pages/AuditTrailPage';
import EligibilityCriteriaPage from './pages/EligibilityCriteriaPage';
import InSilicoPage from './pages/InSilicoPage';
import SiteSelectionPage from './pages/SiteSelectionPage';
import EnrollmentPage from './pages/EnrollmentPage';
import RecruitmentPage from './pages/RecruitmentPage';
import RegulatoryPage from './pages/RegulatoryPage';
import DSMBPage from './pages/DSMBPage';
import TMFPage from './pages/TMFPage';
import AnalyticsPage from './pages/AnalyticsPage';
import SettingsPage from './pages/SettingsPage';

function App() {
    return (
        <ErrorBoundary>
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <Router basename="/agentictrial" future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/user/*" element={
                        <ProtectedRoute allowedRoles={['NON_ADMIN']}>
                            <UserLayout />
                        </ProtectedRoute>
                    } />
                    <Route path="/*" element={
                        <ProtectedRoute allowedRoles={['ADMIN']}>
                            <MainLayout />
                        </ProtectedRoute>
                    } />
                </Routes>
            </Router>
        </ThemeProvider>
        </ErrorBoundary>
    );
}

function MainLayout() {
    return (
        <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
            <Sidebar />
            <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <Box sx={{ flex: 1, overflow: 'auto' }}>
                    <Container maxWidth="xl" sx={{ py: 3, px: { xs: 2, md: 3 } }}>
                        <Routes>
                            <Route path="/" element={<AgentOSDashboard />} />
                            <Route path="/pipeline" element={<TrialPipelinePage />} />
                            <Route path="/trial/:trialId" element={<TrialDetailPage />} />
                            <Route path="/fda-forms" element={<FDAFormsPage />} />
                            <Route path="/screening" element={<ScreeningPage />} />
                            <Route path="/criteria" element={<EligibilityCriteriaPage />} />
                            <Route path="/insilico" element={<InSilicoPage />} />
                            <Route path="/sites" element={<SiteSelectionPage />} />
                            <Route path="/enrollment" element={<EnrollmentPage />} />
                            <Route path="/recruitment" element={<RecruitmentPage />} />
                            <Route path="/regulatory" element={<RegulatoryPage />} />
                            <Route path="/dsmb" element={<DSMBPage />} />
                            <Route path="/tmf" element={<TMFPage />} />
                            <Route path="/analytics" element={<AnalyticsPage />} />
                            <Route path="/monitoring" element={<MonitoringDashboard />} />
                            <Route path="/approvals" element={<ApprovalQueuePage />} />
                            <Route path="/safety" element={<SafetyMonitorPage />} />
                            <Route path="/data-quality" element={<DataQualityPage />} />
                            <Route path="/audit" element={<AuditTrailPage />} />
                            <Route path="/settings" element={<SettingsPage />} />
                            <Route path="*" element={<NotFound />} />
                        </Routes>
                    </Container>
                </Box>
            </Box>
            <TrialChatWidget />
        </Box>
    );
}

export default App;
