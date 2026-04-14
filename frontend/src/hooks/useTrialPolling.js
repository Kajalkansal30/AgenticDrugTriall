import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import axios from 'axios';
import { API_BASE_URL, API } from '../config/api';

const _stores = {};

function getOrCreateStore(trialId) {
    if (_stores[trialId]) return _stores[trialId];

    const store = {
        data: {
            trialData: null,
            pipelineState: null,
            completedAgents: [],
            runningAgents: [],
            pendingGates: [],
            fdaForms: [],
            loading: true,
        },
        listeners: new Set(),
        subscriberCount: 0,
        intervalId: null,
        pollInFlight: false,
        version: 0,
    };

    store.notify = () => {
        store.version++;
        store.listeners.forEach((l) => l());
    };

    store.poll = async () => {
        if (store.pollInFlight) return;
        store.pollInFlight = true;
        const token = localStorage.getItem('agentictrial_token');
        const headers = { Authorization: `Bearer ${token}` };
        try {
            const [stateResp, trialResp, gatesResp, formsResp] = await Promise.all([
                axios.get(`${API_BASE_URL}${API.fdaTrialState(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.trialDetail(trialId)}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.gatesPending}?trial_id=${trialId}`, { headers }).catch(() => null),
                axios.get(`${API_BASE_URL}${API.fdaFilled}?trial_id=${trialId}`, { headers }).catch(() => null),
            ]);

            const prev = store.data;
            const state = stateResp?.data || null;

            // Preserve previous state on API failure -- don't reset to empty
            const newCompleted = state?.completed_agents ?? prev.completedAgents;
            const newRunning = state?.running_agents ?? prev.runningAgents;

            // Debounce: don't accept a "downgrade" in completed agents unless it persists
            // (protects against transient backend glitches returning partial state)
            const completedDowngraded = newCompleted.length < prev.completedAgents.length && prev.completedAgents.length > 0;
            if (completedDowngraded) {
                store._downgradeCount = (store._downgradeCount || 0) + 1;
                if (store._downgradeCount < 3) {
                    // Skip this poll's state update -- keep previous data
                    store.pollInFlight = false;
                    return;
                }
            } else {
                store._downgradeCount = 0;
            }

            store.data = {
                pipelineState: state || prev.pipelineState,
                trialData: trialResp?.data || prev.trialData,
                completedAgents: newCompleted,
                runningAgents: newRunning,
                pendingGates: gatesResp?.data?.gates ?? prev.pendingGates,
                fdaForms: formsResp?.data?.forms ?? prev.fdaForms,
                loading: false,
            };
            store.notify();
        } catch (err) {
            if (err?.response?.status === 429) {
                store.adjustInterval(30000);
            }
        }
        store.pollInFlight = false;
    };

    store.adjustInterval = (ms) => {
        if (store.intervalId) clearInterval(store.intervalId);
        store.intervalId = setInterval(store.poll, ms);
    };

    store.start = () => {
        store.subscriberCount++;
        if (store.subscriberCount === 1) {
            if (!store.data.pipelineState) {
                store.poll();
            }
            const hasCached = store.data.pipelineState != null;
            const isComplete = hasCached && (
                store.data.pipelineState?.pipeline_status === 'complete' ||
                store.data.pipelineState?.status === 'complete' ||
                (store.data.completedAgents.length > 0 && store.data.runningAgents.length === 0)
            );
            store.intervalId = setInterval(store.poll, isComplete ? 30000 : 8000);
        }
    };

    store.stop = () => {
        store.subscriberCount--;
        if (store.subscriberCount <= 0) {
            store.subscriberCount = 0;
            if (store.intervalId) { clearInterval(store.intervalId); store.intervalId = null; }
        }
    };

    _stores[trialId] = store;
    return store;
}

export default function useTrialPolling(trialId) {
    const storeRef = useRef(null);
    if (trialId && (!storeRef.current || storeRef.current._trialId !== trialId)) {
        storeRef.current = getOrCreateStore(trialId);
        storeRef.current._trialId = trialId;
    }
    const store = storeRef.current;

    const subscribe = useCallback((listener) => {
        if (!store) return () => {};
        store.listeners.add(listener);
        return () => store.listeners.delete(listener);
    }, [store]);

    const getSnapshot = useCallback(() => {
        if (!store) return null;
        return store.version;
    }, [store]);

    useSyncExternalStore(subscribe, getSnapshot);

    useEffect(() => {
        if (!store) return;
        store.start();
        return () => store.stop();
    }, [store]);

    const data = store?.data || {
        trialData: null, pipelineState: null, completedAgents: [],
        runningAgents: [], pendingGates: [], fdaForms: [], loading: !trialId,
    };

    const agentOutputs = data.pipelineState?.agent_outputs || {};

    const getAgentOutput = useCallback((agentName) => {
        const raw = agentOutputs[agentName] || {};
        const output = raw.result?.result || raw.result || raw;
        if (output && typeof output === 'object' && !output.reasoning && raw.reasoning) {
            output.reasoning = raw.reasoning;
        }
        if (output && typeof output === 'object' && !output.duration_ms && raw.duration_ms) {
            output.duration_ms = raw.duration_ms;
        }
        return output;
    }, [agentOutputs]);

    const getAgentAction = useCallback((agentName) => {
        const raw = agentOutputs[agentName] || {};
        return raw.action || raw.result?.action || null;
    }, [agentOutputs]);

    const getAgentConfidence = useCallback((agentName) => {
        const raw = agentOutputs[agentName] || {};
        return raw.confidence || raw.result?.confidence || raw.result?.result?.confidence || null;
    }, [agentOutputs]);

    return {
        trialData: data.trialData,
        pipelineState: data.pipelineState,
        completedAgents: data.completedAgents,
        runningAgents: data.runningAgents,
        pendingGates: data.pendingGates,
        fdaForms: data.fdaForms,
        agentOutputs,
        loading: data.loading,
        getAgentOutput,
        getAgentAction,
        getAgentConfidence,
        refresh: store?.poll || (() => {}),
    };
}
