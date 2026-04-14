import { useState, useEffect, useCallback, useRef } from 'react';
import { API_BASE_URL, API } from '../config/api';

export default function useSSE(trialId = null) {
    const [events, setEvents] = useState([]);
    const [connected, setConnected] = useState(false);
    const eventSourceRef = useRef(null);

    const connect = useCallback(() => {
        const url = trialId
            ? `${API_BASE_URL}${API.streamTrial(trialId)}`
            : `${API_BASE_URL}${API.streamAgents}`;

        const es = new EventSource(url);
        eventSourceRef.current = es;

        es.addEventListener('connected', () => setConnected(true));

        es.addEventListener('agent_activity', (e) => {
            try {
                const data = JSON.parse(e.data);
                setEvents((prev) => [data, ...prev].slice(0, 200));
            } catch {}
        });

        es.addEventListener('heartbeat', () => {});

        es.onerror = () => {
            setConnected(false);
            es.close();
            setTimeout(connect, 5000);
        };
    }, [trialId]);

    useEffect(() => {
        connect();
        return () => {
            if (eventSourceRef.current) eventSourceRef.current.close();
        };
    }, [connect]);

    const clearEvents = useCallback(() => setEvents([]), []);

    return { events, connected, clearEvents };
}
