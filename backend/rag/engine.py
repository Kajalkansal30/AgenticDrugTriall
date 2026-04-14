"""
RAG Engine — Retrieval-Augmented Generation using Qdrant.
"""

import logging
from typing import Optional

from backend.memory.knowledge_base import index_document, search

logger = logging.getLogger("rag_engine")


async def ingest_protocol(text: str, trial_id: str, metadata: Optional[dict] = None) -> str:
    chunks = chunk_text(text, chunk_size=500, overlap=50)
    ids = []
    for i, chunk in enumerate(chunks):
        meta = {
            "trial_id": trial_id,
            "doc_type": "protocol",
            "chunk_index": i,
            "total_chunks": len(chunks),
            **(metadata or {}),
        }
        doc_id = await index_document(chunk, meta)
        if doc_id:
            ids.append(doc_id)
    logger.info(f"Ingested protocol for trial {trial_id}: {len(ids)} chunks")
    return f"Indexed {len(ids)} chunks"


async def query_knowledge(query: str, limit: int = 5) -> list[dict]:
    return await search(query, limit=limit)


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 50) -> list[str]:
    words = text.split()
    chunks = []
    i = 0
    while i < len(words):
        chunk = " ".join(words[i : i + chunk_size])
        chunks.append(chunk)
        i += chunk_size - overlap
    return chunks if chunks else [text]
