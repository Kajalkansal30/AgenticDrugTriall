"""
Ollama LLM client for agent reasoning.
Uses qwen2.5:14b for generation, nomic-embed-text for embeddings.
"""

import asyncio
import httpx
import json
import logging
from typing import Optional

from backend.config import OLLAMA_URL, OLLAMA_MODEL, OLLAMA_EMBED_MODEL

logger = logging.getLogger("llm_client")

_MAX_RETRIES_GENERATE = 2
_MAX_RETRIES_EMBED = 3


async def llm_generate(
    prompt: str,
    system_prompt: Optional[str] = None,
    model: Optional[str] = None,
    temperature: float = 0.0,
    max_tokens: int = 2048,
) -> str:
    model = model or OLLAMA_MODEL
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})

    for attempt in range(_MAX_RETRIES_GENERATE):
        try:
            async with httpx.AsyncClient(timeout=180.0) as client:
                resp = await client.post(
                    f"{OLLAMA_URL}/api/chat",
                    json={
                        "model": model,
                        "messages": messages,
                        "stream": False,
                        "options": {"temperature": temperature, "seed": 42, "num_predict": max_tokens},
                        "keep_alive": "24h",
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                content = data.get("message", {}).get("content", "")
                if content:
                    return content
                if attempt < _MAX_RETRIES_GENERATE - 1:
                    logger.warning(f"LLM returned empty content (attempt {attempt+1}), retrying...")
                    await asyncio.sleep(3)
                    continue
                return ""
        except (httpx.TimeoutException, httpx.ConnectError) as e:
            if attempt < _MAX_RETRIES_GENERATE - 1:
                wait = 5 * (attempt + 1)
                logger.warning(f"LLM generation timeout/connect error (attempt {attempt+1}), retrying in {wait}s: {e}")
                await asyncio.sleep(wait)
            else:
                logger.error(f"LLM generation failed after {_MAX_RETRIES_GENERATE} attempts: {e}")
                return f"[LLM Error: {str(e)}]"
        except Exception as e:
            logger.error(f"LLM generation error: {e}")
            return f"[LLM Error: {str(e)}]"
    return "[LLM Error: max retries exceeded]"


async def llm_generate_json(
    prompt: str,
    system_prompt: Optional[str] = None,
    model: Optional[str] = None,
    max_tokens: int = 4096,
) -> dict:
    system = (system_prompt or "") + "\nRespond ONLY with valid JSON, no markdown or explanation."
    raw = await llm_generate(prompt, system_prompt=system, model=model, temperature=0.0, max_tokens=max_tokens)
    raw = raw.strip()
    if raw.startswith("```"):
        lines = raw.split("\n")
        raw = "\n".join(lines[1:-1]) if len(lines) > 2 else raw
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        start = raw.find("{")
        end = raw.rfind("}") + 1
        if start >= 0 and end > start:
            try:
                return json.loads(raw[start:end])
            except json.JSONDecodeError:
                pass
        return {"raw_response": raw, "parse_error": True}


async def llm_embed(text: str, model: Optional[str] = None) -> list[float]:
    model = model or OLLAMA_EMBED_MODEL
    for attempt in range(_MAX_RETRIES_EMBED):
        try:
            async with httpx.AsyncClient(timeout=90.0) as client:
                resp = await client.post(
                    f"{OLLAMA_URL}/api/embeddings",
                    json={"model": model, "prompt": text, "keep_alive": "24h"},
                )
                resp.raise_for_status()
                return resp.json().get("embedding", [])
        except (httpx.TimeoutException, httpx.ConnectError) as e:
            if attempt < _MAX_RETRIES_EMBED - 1:
                logger.warning(f"Embedding timeout (attempt {attempt+1}), retrying in 3s: {e}")
                await asyncio.sleep(3)
            else:
                logger.warning(f"Embedding failed after {_MAX_RETRIES_EMBED} attempts: {e}")
        except Exception as e:
            logger.warning(f"Embedding error: {e}")
            break
    return []
