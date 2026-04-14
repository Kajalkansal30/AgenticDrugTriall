import { useState, useCallback, useRef, useEffect } from 'react';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';

export default function useUserFeedback(trialId, pendingGates = [], completedAgents = []) {
    const [feedbackSent, setFeedbackSent] = useState({});
    const [flagNote, setFlagNote] = useState('');
    const [rerunning, setRerunning] = useState({});
    const [gatesHistory, setGatesHistory] = useState([]);
    const [flaggedNotes, setFlaggedNotes] = useState({});
    const lastResolvedGateRef = useRef({});
    const hydratedRef = useRef(false);
    const flaggedAgentsRef = useRef(new Set());

    const token = localStorage.getItem('agentictrial_token');
    const headers = { Authorization: `Bearer ${token}` };
    let user = {};
    try { user = JSON.parse(localStorage.getItem('agentictrial_user') || '{}'); } catch { user = {}; }

    useEffect(() => {
        if (!trialId || hydratedRef.current) return;
        hydratedRef.current = true;
        axios.get(`${API_BASE_URL}${API.gatesHistory}?trial_id=${trialId}`, { headers })
            .then(resp => {
                const gates = resp.data?.gates || [];
                setGatesHistory(gates);
                const initial = {};
                const rejectedAgents = new Set();
                for (const g of gates) {
                    if (g.status === 'rejected') rejectedAgents.add(g.agent_name);
                }
                for (const g of gates) {
                    if (g.status === 'approved') {
                        if (rejectedAgents.has(g.agent_name)) {
                            initial[g.agent_name] = 'rerun_complete';
                            flaggedAgentsRef.current.add(g.agent_name);
                        } else {
                            initial[g.agent_name] = 'approved';
                        }
                    } else if (g.status === 'rejected') {
                        if (!initial[g.agent_name]) {
                            initial[g.agent_name] = 'flagged';
                            flaggedAgentsRef.current.add(g.agent_name);
                        }
                    }
                }
                setFeedbackSent(prev => ({ ...initial, ...prev }));
            })
            .catch(() => {});
    }, [trialId]);

    useEffect(() => {
        if (!completedAgents.length) return;
        setFeedbackSent(prev => {
            const next = { ...prev };
            let changed = false;
            for (const agent of Object.keys(next)) {
                if (!completedAgents.includes(agent) && next[agent]) {
                    if (next[agent] === 'flagged') {
                        flaggedAgentsRef.current.add(agent);
                    }
                    delete next[agent];
                    changed = true;
                }
            }
            for (const agent of completedAgents) {
                const hasPendingGate = pendingGates.some(g => g.agent_name === agent);
                if (!hasPendingGate && !next[agent]) {
                    if (flaggedAgentsRef.current.has(agent)) {
                        next[agent] = 'rerun_complete';
                        changed = true;
                    } else {
                        next[agent] = 'approved';
                        changed = true;
                    }
                }
            }
            return changed ? next : prev;
        });
    }, [completedAgents, pendingGates]);

    const getGateForAgent = useCallback(
        (agentName) => {
            const matching = pendingGates.filter((g) => g.agent_name === agentName);
            if (matching.length === 0) return undefined;
            return matching.reduce((a, b) => (a.id > b.id ? a : b));
        },
        [pendingGates]
    );

    useEffect(() => {
        pendingGates.forEach((gate) => {
            const agent = gate.agent_name;
            const lastResolved = lastResolvedGateRef.current[agent];
            if (lastResolved && gate.id > lastResolved) {
                setFeedbackSent((prev) => {
                    if (prev[agent]) {
                        const next = { ...prev };
                        delete next[agent];
                        return next;
                    }
                    return prev;
                });
            }
        });
    }, [pendingGates]);

    const handleApprove = useCallback(async (agentName) => {
        flaggedAgentsRef.current.delete(agentName);
        setFlaggedNotes((prev) => { const n = { ...prev }; delete n[agentName]; return n; });
        const gate = getGateForAgent(agentName);
        if (!gate) {
            setFeedbackSent((prev) => ({ ...prev, [agentName]: 'approved' }));
            return true;
        }
        try {
            await axios.post(`${API_BASE_URL}${API.gatesResolve}`, {
                gate_id: gate.id,
                approved: true,
                resolved_by: user.username || 'user',
                note: 'Approved by user',
            }, { headers });
            lastResolvedGateRef.current[agentName] = gate.id;
            setFeedbackSent((prev) => ({ ...prev, [agentName]: 'approved' }));
            return true;
        } catch (err) {
            console.error('Approve failed:', err);
            if (err?.response?.status === 400) {
                lastResolvedGateRef.current[agentName] = gate.id;
                setFeedbackSent((prev) => ({ ...prev, [agentName]: 'approved' }));
                return true;
            }
            return false;
        }
    }, [getGateForAgent, user.username]);

    const handleReject = useCallback(async (agentName, note) => {
        if (!note?.trim()) return false;
        const gate = getGateForAgent(agentName);
        try {
            setRerunning((prev) => ({ ...prev, [agentName]: true }));
            flaggedAgentsRef.current.add(agentName);
            setFlaggedNotes((prev) => ({ ...prev, [agentName]: note }));
            if (gate) {
                await axios.post(`${API_BASE_URL}${API.gatesResolve}`, {
                    gate_id: gate.id,
                    approved: false,
                    resolved_by: user.username || 'user',
                    note: note,
                }, { headers });
                lastResolvedGateRef.current[agentName] = gate.id;
            } else {
                const trialIdForRerun = typeof trialId === 'string' ? trialId : String(trialId);
                await axios.post(`${API_BASE_URL}${API.gatesRerun}`, {
                    trial_id: trialIdForRerun,
                    agent_name: agentName,
                    note: note,
                    resolved_by: user.username || 'user',
                }, { headers });
            }
            setFeedbackSent((prev) => ({ ...prev, [agentName]: 'flagged' }));
            setTimeout(() => {
                setRerunning((prev) => ({ ...prev, [agentName]: false }));
            }, 3000);
            return true;
        } catch (err) {
            console.error('Reject failed:', err);
            setRerunning((prev) => ({ ...prev, [agentName]: false }));
            return false;
        }
    }, [getGateForAgent, user.username, trialId]);

    return {
        feedbackSent,
        flagNote,
        setFlagNote,
        rerunning,
        handleApprove,
        handleReject,
        getGateForAgent,
        gatesHistory,
        flaggedNotes,
    };
}
