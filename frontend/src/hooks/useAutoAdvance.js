import { useMemo } from 'react';

const AGENT_PAGE_MAP = {
    fda_extractor: 'fda',
    protocol_designer: 'criteria',
    insilico_agent: 'insilico',
    site_selector: 'sites',
    patient_matcher: 'screening',
    enrollment_agent: 'enrollment',
    safety_monitor: 'safety',
    recruitment_agent: 'recruitment',
    data_quality_agent: 'data-quality',
    dsmb_agent: 'dsmb',
    regulatory_agent: 'regulatory',
    tmf_agent: 'tmf',
    postmarket_agent: 'postmarket',
    analytics_agent: 'analytics',
};

const PHASE_PAGE_ORDERS = {
    PHASE_I: ['fda', 'criteria', 'insilico', 'sites', 'screening', 'safety', 'enrollment', 'recruitment', 'data-quality', 'regulatory', 'analytics'],
    PHASE_II: ['fda', 'criteria', 'insilico', 'sites', 'screening', 'safety', 'enrollment', 'recruitment', 'data-quality', 'dsmb', 'regulatory', 'tmf', 'analytics'],
    PHASE_III: ['fda', 'criteria', 'insilico', 'sites', 'screening', 'safety', 'enrollment', 'recruitment', 'data-quality', 'dsmb', 'regulatory', 'tmf', 'postmarket', 'analytics'],
};

const DEFAULT_PAGE_ORDER = PHASE_PAGE_ORDERS.PHASE_I;

const AGENT_LABELS = {
    fda_extractor: 'FDA Form Extraction',
    protocol_designer: 'Eligibility Criteria',
    insilico_agent: 'In-Silico Analysis',
    site_selector: 'Site Selection',
    patient_matcher: 'Patient Screening',
    enrollment_agent: 'Enrollment',
    safety_monitor: 'Safety Monitoring',
    recruitment_agent: 'Recruitment',
    data_quality_agent: 'Data Quality',
    dsmb_agent: 'DSMB Review',
    regulatory_agent: 'Regulatory Compliance',
    tmf_agent: 'Trial Master File',
    postmarket_agent: 'Post-Market Surveillance',
    analytics_agent: 'Analytics',
};

const PAGE_NEXT_AGENT = {
    fda: 'protocol_designer',
    criteria: 'insilico_agent',
    insilico: 'site_selector',
    sites: 'patient_matcher',
    screening: 'safety_monitor',
    safety: 'enrollment_agent',
    enrollment: 'recruitment_agent',
    recruitment: 'data_quality_agent',
    'data-quality': 'regulatory_agent',
    dsmb: 'regulatory_agent',
    regulatory: 'tmf_agent',
    tmf: 'postmarket_agent',
    postmarket: 'analytics_agent',
};

const PARALLEL_GROUPS = [
    ['insilico_agent', 'site_selector'],
];

export default function useAutoAdvance(
    trialId,
    currentAgent,
    completedAgents = [],
    pendingGates = [],
    feedbackSent = {},
    agentOutputs = {},
    phase = 'PHASE_I'
) {
    return useMemo(() => {
        const isComplete = completedAgents.includes(currentAgent);
        const gate = pendingGates.find((g) => g.agent_name === currentAgent);
        const hasPendingGate = !!gate;
        const wasApproved = feedbackSent[currentAgent] === 'approved';
        const wasFlagged = feedbackSent[currentAgent] === 'flagged';
        const isRerunComplete = feedbackSent[currentAgent] === 'rerun_complete';

        const raw = agentOutputs[currentAgent] || {};
        const action = raw.action || raw.result?.action || 'recommend';
        const confidence = raw.confidence || raw.result?.confidence || raw.result?.result?.confidence || null;

        const phaseKey = (phase || 'PHASE_I').toUpperCase().replace(/\s+/g, '_');
        const pagesOrder = PHASE_PAGE_ORDERS[phaseKey] || DEFAULT_PAGE_ORDER;

        const currentPage = AGENT_PAGE_MAP[currentAgent] || 'fda';
        const currentIdx = pagesOrder.indexOf(currentPage);

        const parallelGroup = PARALLEL_GROUPS.find(g => g.includes(currentAgent));
        const parallelSiblingsDone = parallelGroup
            ? parallelGroup.every(a => completedAgents.includes(a))
            : true;
        const parallelSiblingsHaveGates = parallelGroup
            ? parallelGroup.some(a => a !== currentAgent && pendingGates.some(g => g.agent_name === a))
            : false;

        let nextPage = null;
        if (currentIdx >= 0 && currentIdx < pagesOrder.length - 1) {
            if (parallelGroup && parallelSiblingsDone) {
                const lastSiblingPage = AGENT_PAGE_MAP[parallelGroup[parallelGroup.length - 1]];
                const lastIdx = pagesOrder.indexOf(lastSiblingPage);
                nextPage = lastIdx >= 0 && lastIdx < pagesOrder.length - 1
                    ? pagesOrder[lastIdx + 1]
                    : pagesOrder[currentIdx + 1];
            } else {
                nextPage = pagesOrder[currentIdx + 1];
            }
        }
        const nextPagePath = nextPage ? `/user/trial/${trialId}/${nextPage}` : null;

        const nextAgentLabel = AGENT_LABELS[PAGE_NEXT_AGENT[currentPage]] || nextPage;

        let shouldAutoAdvance = false;
        let shouldShowModal = false;
        let stopReason = '';

        if (!isComplete) {
            if (wasFlagged) {
                stopReason = 'Agent is re-analyzing with your feedback...';
            }
        } else if (isRerunComplete) {
            shouldShowModal = true;
            stopReason = 'Agent has re-analyzed based on your feedback — please review the updated results';
        } else if (wasApproved) {
            if (parallelGroup && !parallelSiblingsDone) {
                shouldAutoAdvance = false;
                stopReason = 'Waiting for parallel agent to complete...';
            } else {
                shouldAutoAdvance = true;
            }
        } else if (hasPendingGate) {
            shouldShowModal = true;
            if (currentAgent === 'fda_extractor') {
                stopReason = 'Review extracted FDA form fields and sign before continuing';
            } else if (action === 'defer') {
                stopReason = 'Agent deferred — review recommended before proceeding';
            } else {
                stopReason = 'Review recommended before proceeding';
            }
        } else {
            shouldShowModal = true;
            if (wasFlagged) {
                stopReason = 'Agent has re-analyzed based on your feedback — please review the updated results';
            } else {
                stopReason = 'Agent completed — please review and approve before proceeding';
            }
        }

        const isLastPage = nextPage === null;

        return {
            shouldAutoAdvance: shouldAutoAdvance && !isLastPage,
            shouldShowModal,
            stopReason,
            nextPagePath,
            nextPageLabel: nextAgentLabel,
            isComplete,
            isLastPage,
            action,
            confidence,
            hasPendingGate,
            gate,
            parallelSiblingsDone,
            isRerunComplete,
        };
    }, [trialId, currentAgent, completedAgents, pendingGates, feedbackSent, agentOutputs, phase]);
}

const USER_PAGES_ORDER = DEFAULT_PAGE_ORDER;
export { AGENT_LABELS, AGENT_PAGE_MAP, PHASE_PAGE_ORDERS, USER_PAGES_ORDER };
