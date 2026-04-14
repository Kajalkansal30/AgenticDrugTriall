import React, { useState } from 'react';
import { Fab, Dialog, DialogTitle, DialogContent, Box, TextField, IconButton, Typography, Paper } from '@mui/material';
import ChatIcon from '@mui/icons-material/Chat';
import SendIcon from '@mui/icons-material/Send';
import CloseIcon from '@mui/icons-material/Close';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';
import PALETTE from '../constants/colors';

export default function TrialChatWidget() {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);

    const sendMessage = async () => {
        if (!input.trim() || loading) return;
        const userMsg = { role: 'user', content: input };
        setMessages((prev) => [...prev, userMsg]);
        setInput('');
        setLoading(true);
        try {
            const token = localStorage.getItem('agentictrial_token');
            const resp = await axios.post(`${API_BASE_URL}${API.chat}`, { message: input }, { headers: { Authorization: `Bearer ${token}` } });
            setMessages((prev) => [...prev, { role: 'assistant', content: resp.data.response }]);
        } catch {
            setMessages((prev) => [...prev, { role: 'assistant', content: 'Sorry, I could not process your request.' }]);
        }
        setLoading(false);
    };

    return (
        <>
            <Fab onClick={() => setOpen(true)} sx={{ position: 'fixed', bottom: 24, right: 24, bgcolor: PALETTE.teal, color: '#fff', '&:hover': { bgcolor: PALETTE.navy } }}>
                <ChatIcon />
            </Fab>
            <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { height: '60vh', display: 'flex', flexDirection: 'column' } }}>
                <DialogTitle sx={{ bgcolor: PALETTE.navy, color: '#fff', display: 'flex', alignItems: 'center', gap: 1, py: 1.5 }}>
                    <SmartToyIcon sx={{ color: PALETTE.teal }} />
                    <Typography fontWeight={700}>Trial Assistant</Typography>
                    <Box sx={{ flex: 1 }} />
                    <IconButton onClick={() => setOpen(false)} sx={{ color: '#fff' }}><CloseIcon /></IconButton>
                </DialogTitle>
                <DialogContent sx={{ flex: 1, overflow: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {messages.map((m, i) => (
                        <Box key={i} sx={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
                            <Paper sx={{ p: 1.5, bgcolor: m.role === 'user' ? PALETTE.navy : PALETTE.bgAlt, color: m.role === 'user' ? '#fff' : PALETTE.navy, border: 'none' }}>
                                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontSize: '0.875rem' }}>{m.content}</Typography>
                            </Paper>
                        </Box>
                    ))}
                    {loading && <Typography variant="caption" color="text.secondary">Agent thinking...</Typography>}
                </DialogContent>
                <Box sx={{ p: 1.5, borderTop: `1px solid ${PALETTE.border}`, display: 'flex', gap: 1 }}>
                    <TextField fullWidth size="small" placeholder="Ask about trials, agents, regulations..." value={input}
                        onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendMessage()} />
                    <IconButton onClick={sendMessage} disabled={loading} sx={{ color: PALETTE.teal }}><SendIcon /></IconButton>
                </Box>
            </Dialog>
        </>
    );
}
