"""
PDF Ingestion Utility — Extract text from PDFs page by page,
score pages by information density, and build LLM-ready context
from the most content-rich pages.
"""

import re
import math
import logging
from typing import List, Dict, Any, Optional
from pathlib import Path

logger = logging.getLogger(__name__)


def clean_cid_artifacts(text: str) -> str:
    """Remove (cid:NNN) PDF encoding artifacts and collapse excessive whitespace."""
    if not text:
        return ""
    cleaned = re.sub(r'\(cid:\d+\)', '', text)
    cleaned = re.sub(r'[ \t]{3,}', ' ', cleaned)
    return cleaned


def clean_text(text: str) -> str:
    if not text:
        return ""
    return re.sub(r'\s+', ' ', text).strip()


def extract_text_by_page(pdf_path: str) -> List[Dict[str, Any]]:
    try:
        import fitz
        doc = fitz.open(pdf_path)
        pages = []
        for i, page in enumerate(doc):
            pages.append({"page": i + 1, "text": page.get_text()})
        doc.close()
        return pages
    except Exception as e:
        logger.error(f"Error extracting text from {pdf_path}: {e}")
        return []


def extract_full_text_with_markers(pdf_path: str) -> str:
    """Extract full text with --- PAGE N --- markers between pages."""
    try:
        import pdfplumber
        with pdfplumber.open(pdf_path) as pdf:
            return "\n".join(
                f"\n--- PAGE {i + 1} ---\n{p.extract_text() or ''}"
                for i, p in enumerate(pdf.pages)
            )
    except Exception:
        pages = extract_text_by_page(pdf_path)
        return "\n".join(
            f"\n--- PAGE {p['page']} ---\n{p['text']}"
            for p in pages
        )


def _is_toc_page(text: str) -> bool:
    lines = [l for l in text.split('\n') if l.strip()]
    if len(lines) < 6:
        return False
    dot_lines = sum(1 for l in lines if re.search(r'\.{5,}', l))
    return dot_lines / len(lines) > 0.3


def _score_page(text: str) -> float:
    """Score a page by information density — higher = more extractable content.

    Rewards: bullet lists, numbered items, lab ranges, section headers,
    structured data, medical/regulatory terms, tables.
    Penalizes: boilerplate headers, very short pages, reference-only pages.
    """
    if not text or not text.strip():
        return 0.0
    if _is_toc_page(text):
        return 0.05

    lines = [l for l in text.split('\n') if l.strip()]
    words = text.split()
    word_count = len(words)
    if word_count < 30:
        return 0.1

    score = 0.3
    bullet_lines = sum(1 for l in lines
                       if re.match(r'\s*[\u2022\u25cf\u25cb\-\*\(cid:\d+\)]\s', l)
                       or re.match(r'\s*o\s+[A-Z]', l))
    score += min(0.2, bullet_lines * 0.02)

    numbered_lines = sum(1 for l in lines
                         if re.match(r'\s*\d+[\.\)]\s', l)
                         or re.match(r'\s*[a-z][\.\)]\s', l))
    score += min(0.15, numbered_lines * 0.02)

    numeric_values = len(re.findall(
        r'(?:\d+(?:\.\d+)?)\s*(?:mg|kg|mm|ml|µ|%|mmol|µmol|/mm|ULN|x\s*ULN|msec|years?|days?|weeks?|months?)',
        text, re.IGNORECASE
    ))
    score += min(0.2, numeric_values * 0.03)

    range_patterns = len(re.findall(
        r'[<>≤≥±]\s*\d|(?:\d+\s*[-–]\s*\d+)|(?:within\s+(?:the\s+)?normal)',
        text, re.IGNORECASE
    ))
    score += min(0.15, range_patterns * 0.03)

    section_headers = sum(1 for l in lines
                          if re.match(r'\s*\d+\.\d+\.?\s+[A-Z]', l)
                          or (l.strip().isupper() and 3 < len(l.strip()) < 80))
    score += min(0.1, section_headers * 0.03)

    unique_words = len(set(w.lower() for w in words if len(w) > 3))
    diversity = unique_words / max(word_count, 1)
    score += diversity * 0.15

    return min(1.0, score)


def _find_primary_section(pages: List[str], section_markers: List[str],
                          toc_indices: set) -> Optional[range]:
    """Find the primary content section by looking for actual section headers
    (e.g. "4.1.", "4.2.", "4.3.") rather than just keyword mentions.

    Returns a page range covering the section start through the end of
    the last subsection.
    """
    header_pattern = re.compile(
        r'^\s*\d+\.\d+\.?\s+(?:Screening|Inclusion|Exclusion|Eligibility|Selection)',
        re.IGNORECASE | re.MULTILINE,
    )
    section_start_pattern = re.compile(
        r'^\s*\d+\.\s+(?:SELECTION\s+OF\s+PATIENTS|ELIGIBILITY|STUDY\s+POPULATION)',
        re.IGNORECASE | re.MULTILINE,
    )

    start_idx = None
    end_idx = None
    for i, pg in enumerate(pages):
        if i in toc_indices:
            continue
        if section_start_pattern.search(pg):
            start_idx = i
        if header_pattern.search(pg):
            if start_idx is None:
                start_idx = i
            end_idx = i

    if start_idx is not None and end_idx is not None:
        return range(start_idx, min(len(pages), end_idx + 2))

    for marker in section_markers:
        for i, pg in enumerate(pages):
            if i in toc_indices:
                continue
            if marker in pg.upper():
                return range(i, min(len(pages), i + 4))
    return None


def build_smart_context(
    full_text: str,
    max_chars: int = 18000,
    purpose: Optional[str] = None,
) -> str:
    """Build LLM-ready context from PDF text.

    Strategy:
    1. Find the primary section (e.g. the actual criteria section with
       numbered subsections) and reserve it completely.
    2. Fill remaining budget with highest density-scored pages.
    """
    pages = re.split(r'\n--- PAGE \d+ ---\n', full_text)
    pages = [p for p in pages if p.strip()]
    if not pages:
        return clean_cid_artifacts(full_text[:max_chars])

    toc_indices = set()
    page_scores = []
    for i, page_text in enumerate(pages):
        if _is_toc_page(page_text):
            toc_indices.add(i)
            page_scores.append(0.0)
        else:
            page_scores.append(_score_page(page_text))

    primary_section = None
    if purpose == "criteria":
        primary_section = _find_primary_section(
            pages,
            ['INCLUSION CRITERIA', 'EXCLUSION CRITERIA', 'SCREENING CRITERIA',
             'ELIGIBILITY CRITERIA', 'SELECTION OF PATIENTS'],
            toc_indices,
        )
    elif purpose == "fda_forms":
        primary_section = _find_primary_section(
            pages,
            ['SPONSOR', 'INVESTIGATOR', 'STUDY SITES', 'IRB'],
            toc_indices,
        )

    always_first = clean_cid_artifacts(pages[0]) if pages else ""
    budget = max_chars - len(always_first) - 100

    reserved_indices = set()
    reserved_chunks = []
    reserved_len = 0

    if primary_section:
        for idx in primary_section:
            if idx in toc_indices:
                continue
            cleaned = clean_cid_artifacts(pages[idx])
            reserved_indices.add(idx)
            reserved_chunks.append((idx, cleaned))
            reserved_len += len(cleaned)

    remaining_budget = budget - reserved_len

    purpose_bonuses = {}
    if purpose == "criteria":
        purpose_bonuses = {
            'SCREENING': 0.3, 'INCLUSION': 0.3, 'EXCLUSION': 0.3,
            'ELIGIBILITY': 0.25, 'LABORATORY': 0.15,
        }
    elif purpose == "fda_forms":
        purpose_bonuses = {
            'SPONSOR': 0.3, 'INVESTIGATOR': 0.3, 'IRB': 0.25,
            'ETHICS COMMITTEE': 0.25, 'STUDY SITES': 0.2,
            'CLINICAL LABORATORY': 0.2, 'SYNOPSIS': 0.15,
            'STUDY DRUG': 0.15, 'DOSAGE': 0.15,
        }

    fill_candidates = []
    for i, page_text in enumerate(pages):
        if i in reserved_indices or i in toc_indices or i == 0:
            continue
        score = page_scores[i]
        upper = page_text.upper()
        for keyword, bval in purpose_bonuses.items():
            if keyword in upper:
                score += bval
        fill_candidates.append((i, score, page_text))
    fill_candidates.sort(key=lambda x: x[1], reverse=True)

    fill_chunks = []
    fill_len = 0
    for page_idx, score, page_text in fill_candidates:
        if score < 0.2:
            break
        cleaned = clean_cid_artifacts(page_text)
        if fill_len + len(cleaned) > remaining_budget:
            leftover = remaining_budget - fill_len
            if leftover > 300:
                fill_chunks.append((page_idx, cleaned[:leftover]))
                fill_len += leftover
            break
        fill_chunks.append((page_idx, cleaned))
        fill_len += len(cleaned)

    all_chunks = reserved_chunks + fill_chunks
    all_chunks.sort(key=lambda x: x[0])

    result = always_first
    for _, chunk in all_chunks:
        result += "\n\n" + chunk

    if len(result.strip()) < 500:
        return clean_cid_artifacts(full_text[:max_chars])

    return result


def chunk_text_with_meta(pages: List[Dict[str, Any]], chunk_size: int = 1000) -> List[Dict[str, Any]]:
    chunks = []
    for p in pages:
        text = clean_text(p["text"])
        if not text:
            continue
        for i in range(0, len(text), chunk_size):
            chunks.append({"text": text[i:i + chunk_size], "page": p["page"]})
    return chunks


def process_pdf_document(pdf_path: str) -> Dict[str, Any]:
    filename = Path(pdf_path).name
    pages = extract_text_by_page(pdf_path)
    chunks = chunk_text_with_meta(pages)
    full_text = " ".join([p["text"] for p in pages])
    return {
        "source": filename,
        "type": "PDF",
        "full_text": clean_text(full_text),
        "chunks": chunks,
    }
