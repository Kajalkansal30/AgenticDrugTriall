import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box, Typography, Paper, Button, CircularProgress, Alert,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ScienceIcon from '@mui/icons-material/Science';
import axios from 'axios';
import { API_BASE_URL, API } from '../../config/api';
import PALETTE from '../../constants/colors';

export default function UserTrialFlow() {
    const navigate = useNavigate();
    const [pdfFile, setPdfFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    const fileInputRef = useRef(null);

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };

    const handleUpload = async () => {
        if (!pdfFile) return;
        setUploading(true);
        setError('');
        try {
            const formData = new FormData();
            formData.append('file', pdfFile);
            const user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}');
            if (user.username) formData.append('created_by', user.username);
            const resp = await axios.post(`${API_BASE_URL}${API.fdaUpload}`, formData, {
                headers: { ...headers, 'Content-Type': 'multipart/form-data' },
                timeout: 300000,
            });
            const newTrialId = resp.data.trial_id;
            navigate(`/user/trial/${newTrialId}/fda`);
        } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.detail || 'Upload failed. Please try again.');
        }
        setUploading(false);
    };

    return (
        <Box sx={{ maxWidth: 700, mx: 'auto', mt: 4 }}>
            <Box sx={{ textAlign: 'center', mb: 4 }}>
                <ScienceIcon sx={{ fontSize: 48, color: PALETTE.teal, mb: 1 }} />
                <Typography variant="h4" fontWeight={700} sx={{ color: PALETTE.navy, mb: 0.5 }}>
                    New Trial Analysis
                </Typography>
                <Typography variant="body1" sx={{ color: PALETTE.slate }}>
                    Upload a clinical trial protocol PDF to begin. Our AI agents will automatically
                    extract FDA form fields, analyze eligibility criteria, screen patients, and more.
                </Typography>
            </Box>

            {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError('')}>{error}</Alert>}

            <Paper
                onClick={() => !uploading && fileInputRef.current?.click()}
                sx={{
                    p: 6, textAlign: 'center', cursor: uploading ? 'default' : 'pointer',
                    border: `2px dashed ${pdfFile ? PALETTE.teal : PALETTE.border}`,
                    borderRadius: 3,
                    bgcolor: pdfFile ? PALETTE.tealBg : '#FAFBFC',
                    transition: 'all 0.2s',
                    '&:hover': uploading ? {} : { borderColor: PALETTE.teal, bgcolor: PALETTE.tealBg },
                }}
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf"
                    hidden
                    onChange={(e) => setPdfFile(e.target.files[0])}
                />
                {uploading ? (
                    <>
                        <CircularProgress sx={{ color: PALETTE.teal, mb: 2 }} />
                        <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy, mb: 0.5 }}>
                            Uploading & Launching Pipeline...
                        </Typography>
                        <Typography variant="body2" sx={{ color: PALETTE.slate }}>
                            This may take a moment. You will be redirected automatically.
                        </Typography>
                    </>
                ) : (
                    <>
                        <CloudUploadIcon sx={{ fontSize: 56, color: pdfFile ? PALETTE.teal : PALETTE.slateMuted, mb: 1.5 }} />
                        <Typography variant="h6" fontWeight={600} sx={{ color: PALETTE.navy, mb: 0.5 }}>
                            {pdfFile ? pdfFile.name : 'Click or drag to upload protocol PDF'}
                        </Typography>
                        <Typography variant="body2" sx={{ color: PALETTE.slate }}>
                            {pdfFile
                                ? `${(pdfFile.size / 1024 / 1024).toFixed(1)} MB — ready to launch`
                                : 'Supports clinical trial protocol documents (.pdf)'}
                        </Typography>
                    </>
                )}
            </Paper>

            {pdfFile && !uploading && (
                <Box sx={{ textAlign: 'center', mt: 3 }}>
                    <Button
                        variant="contained"
                        onClick={handleUpload}
                        startIcon={<CloudUploadIcon />}
                        sx={{
                            bgcolor: PALETTE.teal,
                            '&:hover': { bgcolor: PALETTE.tealLight },
                            textTransform: 'none',
                            fontWeight: 600,
                            py: 1.5,
                            px: 5,
                            borderRadius: 2,
                            fontSize: '1rem',
                        }}
                    >
                        Launch Analysis
                    </Button>
                    <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: PALETTE.slateMuted }}>
                        The AI pipeline will run 7+ specialized agents automatically
                    </Typography>
                </Box>
            )}

            <Paper sx={{ p: 3, mt: 4, bgcolor: PALETTE.bgAlt, borderRadius: 2 }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ color: PALETTE.navy, mb: 1.5 }}>
                    What happens after upload?
                </Typography>
                {[
                    { step: '1', text: 'FDA Forms are auto-filled from your protocol (Form 1571 & 1572)' },
                    { step: '2', text: 'Eligibility criteria are extracted (screening, inclusion, exclusion)' },
                    { step: '3', text: 'In-silico analysis runs DDI checks, toxicity prediction, PK/PD estimates' },
                    { step: '4', text: 'Trial sites are matched from ClinicalTrials.gov' },
                    { step: '5', text: 'Patients are screened against criteria with detailed reasoning' },
                    { step: '6', text: 'Enrollment packets and safety monitoring are prepared' },
                ].map((item) => (
                    <Box key={item.step} sx={{ display: 'flex', gap: 1.5, mb: 1 }}>
                        <Box sx={{
                            width: 24, height: 24, borderRadius: '50%', bgcolor: PALETTE.teal,
                            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.75rem', fontWeight: 700, flexShrink: 0,
                        }}>
                            {item.step}
                        </Box>
                        <Typography variant="body2" sx={{ color: PALETTE.navy, pt: 0.2 }}>{item.text}</Typography>
                    </Box>
                ))}
                <Typography variant="caption" sx={{ color: PALETTE.slateMuted, mt: 1.5, display: 'block' }}>
                    Each step will pause for your review and approval before advancing to the next.
                </Typography>
            </Paper>
        </Box>
    );
}
