"""
Biomedical entity extraction powered by SciSpaCy + UMLS EntityLinker.

Provides ``extract_bio_entities`` which returns entities with UMLS CUI codes,
canonical names, and semantic types (TUIs).  Also exposes TUI-based helper
functions for classifying entities into pharma-grade categories (targets,
chemicals, diseases, procedures).
"""

import logging
from typing import Any, Dict, List, Optional, Set

logger = logging.getLogger("bio_nlp")

# ── UMLS Semantic Type (TUI) Constants ────────────────────────────────────────

TARGET_TUIS: Set[str] = {
    "T116",  # Amino Acid, Peptide, or Protein
    "T123",  # Biologically Active Substance
    "T028",  # Gene or Genome
    "T126",  # Enzyme
}

CHEMICAL_TUIS: Set[str] = {
    "T121",  # Pharmacologic Substance
    "T109",  # Organic Chemical
    "T122",  # Biomedical or Dental Material
    "T195",  # Antibiotic
    "T200",  # Clinical Drug
}

DISEASE_TUIS: Set[str] = {
    "T047",  # Disease or Syndrome
    "T191",  # Neoplastic Process (Cancer)
    "T046",  # Pathologic Function
    "T048",  # Mental or Behavioral Dysfunction
    "T184",  # Sign or Symptom
}

PROCEDURE_TUIS: Set[str] = {
    "T059",  # Laboratory Procedure
    "T060",  # Diagnostic Procedure
    "T061",  # Therapeutic or Preventive Procedure
}

PATHWAY_TUIS: Set[str] = {
    "T044",  # Molecular Function
    "T049",  # Cell or Molecular Dysfunction
}

FINDING_TUIS: Set[str] = {
    "T033",  # Finding
    "T034",  # Laboratory or Test Result
}

ALL_MEDICAL_TUIS: Set[str] = (
    TARGET_TUIS | CHEMICAL_TUIS | DISEASE_TUIS | PROCEDURE_TUIS | PATHWAY_TUIS | FINDING_TUIS
)

TUI_CATEGORY_MAP: Dict[str, str] = {}
for _tui in TARGET_TUIS:
    TUI_CATEGORY_MAP[_tui] = "TARGET"
for _tui in CHEMICAL_TUIS:
    TUI_CATEGORY_MAP[_tui] = "CHEMICAL"
for _tui in DISEASE_TUIS:
    TUI_CATEGORY_MAP[_tui] = "DISEASE"
for _tui in PROCEDURE_TUIS:
    TUI_CATEGORY_MAP[_tui] = "PROCEDURE"
for _tui in PATHWAY_TUIS:
    TUI_CATEGORY_MAP[_tui] = "PATHWAY"
for _tui in FINDING_TUIS:
    TUI_CATEGORY_MAP[_tui] = "FINDING"


def _get_nlp():
    from backend.utils.nlp_utils import get_nlp
    return get_nlp("en_core_sci_lg", load_linker=True)


def extract_bio_entities(
    text: str,
    max_chars: int = 5000,
    tui_filter: Optional[Set[str]] = None,
) -> List[Dict[str, Any]]:
    """Extract biomedical entities from *text* using SciSpaCy + UMLS linker.

    Parameters
    ----------
    text : str
        Input text (capped to *max_chars* for performance).
    tui_filter : set[str] | None
        If provided, only return entities whose best-match TUI is in this set.

    Returns
    -------
    list[dict]
        Each dict has keys: ``text``, ``label``, ``start``, ``end``,
        ``umls_id``, ``canonical_name``, ``types`` (set of TUIs),
        ``category``, ``confidence``.
    """
    if not text or not isinstance(text, str):
        return []

    try:
        nlp = _get_nlp()
        doc = nlp(text[:max_chars])

        has_linker = "scispacy_linker" in nlp.pipe_names
        linker = nlp.get_pipe("scispacy_linker") if has_linker else None

        entities: List[Dict[str, Any]] = []
        seen: set = set()

        for ent in doc.ents:
            key = (ent.text.lower(), ent.start_char)
            if key in seen:
                continue
            seen.add(key)

            entity_info: Dict[str, Any] = {
                "text": ent.text,
                "label": ent.label_,
                "start": ent.start_char,
                "end": ent.end_char,
                "umls_id": None,
                "canonical_name": None,
                "types": set(),
                "category": None,
                "confidence": 0.0,
            }

            if has_linker and hasattr(ent._, "kb_ents") and ent._.kb_ents:
                best_cui, score = ent._.kb_ents[0]
                kb_entry = linker.kb.cui_to_entity.get(best_cui)
                if kb_entry:
                    entity_info["umls_id"] = best_cui
                    entity_info["canonical_name"] = kb_entry.canonical_name
                    entity_info["types"] = set(kb_entry.types) if kb_entry.types else set()
                    entity_info["confidence"] = round(score, 3)

                    for tui in entity_info["types"]:
                        if tui in TUI_CATEGORY_MAP:
                            entity_info["category"] = TUI_CATEGORY_MAP[tui]
                            break

            if tui_filter and not (entity_info["types"] & tui_filter):
                continue

            entities.append(entity_info)

        return entities

    except Exception as e:
        logger.error(f"Error extracting bio entities: {e}")
        return []


def classify_entities(
    entities: List[Dict[str, Any]],
) -> Dict[str, List[Dict[str, Any]]]:
    """Bucket a list of entities by their pharma-grade category."""
    result: Dict[str, List[Dict[str, Any]]] = {
        "targets": [],
        "chemicals": [],
        "diseases": [],
        "procedures": [],
        "pathways": [],
        "findings": [],
        "other": [],
    }
    category_key = {
        "TARGET": "targets",
        "CHEMICAL": "chemicals",
        "DISEASE": "diseases",
        "PROCEDURE": "procedures",
        "PATHWAY": "pathways",
        "FINDING": "findings",
    }
    for ent in entities:
        bucket = category_key.get(ent.get("category"), "other")
        result[bucket].append(ent)
    return result


def entities_to_prompt_section(entities: List[Dict[str, Any]], label: str = "UMLS ENTITIES") -> str:
    """Format extracted entities as a text block suitable for LLM prompt injection."""
    if not entities:
        return ""
    lines = [f"\n{label} (verified via UMLS ontology):"]
    for e in entities:
        cui = e.get("umls_id") or "no-CUI"
        canon = e.get("canonical_name") or e["text"]
        cat = e.get("category") or e.get("label", "ENTITY")
        lines.append(f"  - [{cat}] {canon} (CUI: {cui}, text: \"{e['text']}\")")
    return "\n".join(lines)


def _serialize(entities: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Convert set fields to lists for JSON serialization."""
    out = []
    for e in entities:
        e2 = dict(e)
        if isinstance(e2.get("types"), set):
            e2["types"] = sorted(e2["types"])
        out.append(e2)
    return out
