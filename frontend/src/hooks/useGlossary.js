import { useCallback } from 'react';
import GLOSSARY from '../constants/glossary';

export default function useGlossary() {
    const lookup = useCallback((term) => {
        const key = Object.keys(GLOSSARY).find(
            (k) => k.toLowerCase() === term.toLowerCase()
        );
        return key ? GLOSSARY[key] : null;
    }, []);

    const getTooltipText = useCallback((term) => {
        const entry = lookup(term);
        if (!entry) return null;
        let text = `${entry.term}\n\n${entry.definition}`;
        if (entry.ref) text += `\n\nRef: ${entry.ref}`;
        return text;
    }, [lookup]);

    return { lookup, getTooltipText, glossary: GLOSSARY };
}
