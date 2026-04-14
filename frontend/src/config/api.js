export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4500';
export const PYTHON_API_URL = import.meta.env.VITE_PYTHON_API_URL || 'http://localhost:8301';

export const API = {
    health: '/api/health',
    login: '/api/auth/login',
    register: '/api/auth/register',

    trials: '/api/trials',
    trialDetail: (id) => `/api/trials/${id}`,
    trialPipeline: (id) => `/api/trials/${id}/run-pipeline`,
    trialState: (id) => `/api/trials/state/${id}`,

    agentStatus: '/api/agents/status',
    agentCatalog: '/api/agents/catalog',
    agentTrigger: '/api/agents/trigger',

    gatesPending: '/api/gates/pending',
    gatesResolve: '/api/gates/resolve',
    gatesRerun: '/api/gates/rerun',
    gatesHistory: '/api/gates/history',

    eventRecent: '/api/events/recent',
    eventTrial: (id) => `/api/events/trial/${id}`,
    eventPublish: '/api/events/publish',

    safetyReport: '/api/safety/report',
    safetySignals: (id) => `/api/safety/signals/${id}`,

    auditLogs: '/api/audit/logs',
    auditDecisions: '/api/audit/decisions',
    auditVerify: '/api/audit/verify-integrity',

    chat: '/api/chat',

    streamAgents: '/api/stream/agents',
    streamTrial: (id) => `/api/stream/trial/${id}`,

    fdaUpload: '/api/fda/upload',
    fdaDocuments: '/api/fda/documents',
    fdaFilled: '/api/fda/filled',
    fdaStatus: (id) => `/api/fda/status/${id}`,
    fdaPreview: (filename) => `/api/fda/preview/${filename}`,
    fdaDownload: (filename) => `/api/fda/download/${filename}`,
    fdaTrialState: (id) => `/api/fda/trial-state/${id}`,
    fdaTrialStates: '/api/fda/trial-states',
    fdaSign: (id) => `/api/fda/sign/${id}`,
    fdaSignature: (id) => `/api/fda/signature/${id}`,
    fdaFields: (id) => `/api/fda/fields/${id}`,

    insilicoResults: (id) => `/api/insilico/results/${id}`,
    recruitmentResults: (id) => `/api/recruitment/results/${id}`,

    monitoringOverview: '/api/monitoring/overview',
    monitoringEnrollment: (id) => `/api/monitoring/enrollment/${id}`,
};

export const buildUrl = (endpoint) => `${API_BASE_URL}${endpoint}`;
