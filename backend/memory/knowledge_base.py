"""
Knowledge Base — Qdrant-backed RAG retrieval.
Stores protocol documents, ontologies, regulatory rules for agent context.
"""

import logging
import uuid
from typing import Optional

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams, PointStruct

from backend.config import QDRANT_URL
from backend.utils.llm_client import llm_embed

logger = logging.getLogger("knowledge_base")

COLLECTION = "trial_knowledge"
VECTOR_SIZE = 768  # nomic-embed-text dimension

_client: Optional[QdrantClient] = None


def _get_client() -> QdrantClient:
    global _client
    if _client is None:
        _client = QdrantClient(url=QDRANT_URL)
        collections = [c.name for c in _client.get_collections().collections]
        if COLLECTION not in collections:
            _client.create_collection(
                collection_name=COLLECTION,
                vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE),
            )
    return _client


async def index_document(text: str, metadata: dict) -> str:
    client = _get_client()
    embedding = await llm_embed(text)
    if not embedding:
        logger.error("Failed to generate embedding for document")
        return ""
    point_id = str(uuid.uuid4())
    client.upsert(
        collection_name=COLLECTION,
        points=[
            PointStruct(
                id=point_id,
                vector=embedding,
                payload={"text": text[:2000], **metadata},
            )
        ],
    )
    logger.info(f"[KB] Indexed document: {metadata.get('title', 'untitled')}")
    return point_id


async def search(query: str, limit: int = 5, filters: Optional[dict] = None) -> list[dict]:
    client = _get_client()
    embedding = await llm_embed(query)
    if not embedding:
        return []

    try:
        response = client.query_points(
            collection_name=COLLECTION,
            query=embedding,
            limit=limit,
        )
        points = response.points if hasattr(response, 'points') else response
        return [
            {
                "text": hit.payload.get("text", ""),
                "score": hit.score,
                "metadata": {k: v for k, v in hit.payload.items() if k != "text"},
            }
            for hit in points
        ]
    except Exception as e:
        logger.error(f"[KB] Search error: {e}")
        return []


async def get_relevant_context(query: str, trial_id: Optional[str] = None) -> str:
    results = await search(query, limit=3)
    if not results:
        return "No relevant context found in knowledge base."
    chunks = []
    for r in results:
        chunks.append(f"[Relevance: {r['score']:.2f}] {r['text']}")
    return "\n\n".join(chunks)
