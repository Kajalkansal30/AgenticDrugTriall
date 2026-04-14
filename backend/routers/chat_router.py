from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional

from backend.utils.llm_client import llm_generate

router = APIRouter(prefix="/api/chat", tags=["Chat"])


class ChatMessage(BaseModel):
    message: str
    trial_id: Optional[str] = None
    context: Optional[str] = None


@router.post("/")
async def chat(msg: ChatMessage):
    system = (
        "You are an AI assistant for a clinical drug trial platform. "
        "You help users understand trial data, agent decisions, regulatory requirements, "
        "and clinical trial phases (I-IV). Be precise, cite regulatory references when relevant, "
        "and explain clinical terms in plain English."
    )
    prompt = msg.message
    if msg.context:
        prompt = f"Context: {msg.context}\n\nQuestion: {msg.message}"

    response = await llm_generate(prompt, system_prompt=system)
    return {"response": response, "trial_id": msg.trial_id}
