"""
Shared NLP model loader with optional UMLS EntityLinker.

Provides a singleton spaCy pipeline (en_core_sci_lg) that can be loaded with
or without the SciSpaCy UMLS linker.  The linker adds ~9 GB RAM, so it is only
attached when callers explicitly request it via ``load_linker=True``.
"""

import logging
import spacy
from typing import Dict

logger = logging.getLogger("nlp_utils")

_shared_nlp: Dict[str, spacy.Language] = {}


def get_nlp(model_name: str = "en_core_sci_lg", load_linker: bool = False) -> spacy.Language:
    """Return a cached spaCy pipeline, optionally with a UMLS entity linker.

    Parameters
    ----------
    model_name : str
        SpaCy model to load (default ``en_core_sci_lg``).
    load_linker : bool
        If *True*, attach ``scispacy_linker`` with ``linker_name="umls"``.

    Returns
    -------
    spacy.Language
    """
    global _shared_nlp

    cache_key = f"{model_name}_{'linker' if load_linker else 'basic'}"

    if model_name == "en_core_sci_sm" and f"en_core_sci_lg_{'linker' if load_linker else 'basic'}" in _shared_nlp:
        return _shared_nlp[f"en_core_sci_lg_{'linker' if load_linker else 'basic'}"]

    if cache_key in _shared_nlp:
        return _shared_nlp[cache_key]

    logger.info(f"Loading NLP model: {model_name} (linker={load_linker})...")

    disable_pipes = ["parser", "attribute_ruler", "lemmatizer"]
    try:
        nlp = spacy.load(model_name, disable=disable_pipes)
        logger.info(f"Loaded NLP model: {model_name}")
    except Exception as e:
        logger.warning(f"Failed to load {model_name}: {e}")
        fallback = "en_core_sci_sm" if "lg" in model_name else "en_core_web_sm"
        fallback_key = f"{fallback}_{'linker' if load_linker else 'basic'}"
        if fallback_key in _shared_nlp:
            return _shared_nlp[fallback_key]
        try:
            nlp = spacy.load(fallback, disable=["parser", "attribute_ruler", "lemmatizer"])
            model_name = fallback
            logger.info(f"Loaded fallback NLP model: {model_name}")
        except Exception:
            nlp = spacy.load("en_core_web_sm", disable=["parser", "attribute_ruler", "lemmatizer"])
            model_name = "en_core_web_sm"
            logger.warning("Using basic en_core_web_sm")

    if "sentencizer" not in nlp.pipe_names and "parser" not in nlp.pipe_names:
        nlp.add_pipe("sentencizer")

    if load_linker and "sci" in model_name and "scispacy_linker" not in nlp.pipe_names:
        try:
            import scispacy  # noqa: F401
            from scispacy.linking import EntityLinker  # noqa: F401

            logger.info(f"Loading UMLS linker for {model_name}...")
            nlp.add_pipe(
                "scispacy_linker",
                config={
                    "linker_name": "umls",
                    "resolve_abbreviations": True,
                    "threshold": 0.7,
                },
            )
            logger.info(f"UMLS linker added to {model_name}")
        except Exception as e:
            logger.warning(f"Failed to add UMLS linker: {e}")

    _shared_nlp[cache_key] = nlp
    return nlp
