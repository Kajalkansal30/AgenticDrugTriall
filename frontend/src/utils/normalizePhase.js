const PHASE_MAP = {
    'phase 1': 'PHASE_I', 'phase i': 'PHASE_I', '1': 'PHASE_I', 'phase_i': 'PHASE_I', 'phase_1': 'PHASE_I',
    'phase 2': 'PHASE_II', 'phase ii': 'PHASE_II', '2': 'PHASE_II', 'phase_ii': 'PHASE_II', 'phase_2': 'PHASE_II',
    'phase 3': 'PHASE_III', 'phase iii': 'PHASE_III', '3': 'PHASE_III', 'phase_iii': 'PHASE_III', 'phase_3': 'PHASE_III',
    'phase 4': 'PHASE_IV', 'phase iv': 'PHASE_IV', '4': 'PHASE_IV', 'phase_iv': 'PHASE_IV', 'phase_4': 'PHASE_IV',
    'phase 1/phase 2': 'PHASE_II', 'phase 1/2': 'PHASE_II',
    'phase 2/phase 3': 'PHASE_III', 'phase 2/3': 'PHASE_III',
};

export default function normalizePhase(raw) {
    if (!raw) return 'PHASE_I';
    const key = String(raw).toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (PHASE_MAP[key]) return PHASE_MAP[key];

    const canonical = ['PHASE_I', 'PHASE_II', 'PHASE_III', 'PHASE_IV'];
    const upper = String(raw).toUpperCase().replace(/\s+/g, '_');
    if (canonical.includes(upper)) return upper;

    const m = key.match(/phase\s*([1-4]|i{1,3}|iv)/i);
    if (m) {
        const roman = { i: 'PHASE_I', ii: 'PHASE_II', iii: 'PHASE_III', iv: 'PHASE_IV' };
        return roman[m[1].toLowerCase()] || PHASE_MAP[`phase ${m[1]}`] || 'PHASE_I';
    }
    return 'PHASE_I';
}
