from __future__ import annotations

import asyncio
from typing import Any, Callable

import httpx
from fastapi import APIRouter, Depends, HTTPException

from app.logger import log_event
from app.whatsapp_router import require_api_key
from reception.agent import create_model, run_reception_agent
from schemas.assistant import ChatRequest, ChatResponse


def create_assistant_router(
    model_factory: Callable[[], Any] | None = None,
    http: httpx.AsyncClient | None = None,
) -> APIRouter:
    router = APIRouter(prefix="/assistant", dependencies=[Depends(require_api_key)])

    @router.post("/chat", response_model=ChatResponse)
    async def chat(payload: ChatRequest):
        try:
            answer, tools = await run_reception_agent(payload, model_factory=model_factory or create_model, http=http)
        except Exception as error:
            cause = error.__cause__ or error
            status = getattr(cause, "status_code", None)
            # Só a classificação técnica: nunca pergunta, nomes ou corpo do provedor.
            log_event("assistant_agent_failed", error_type=type(cause).__name__,
                      timeout=isinstance(error, asyncio.TimeoutError),
                      status=status if isinstance(status, int) else None)
            raise HTTPException(status_code=502, detail="Não foi possível consultar a IA agora.") from None
        log_event("assistant_agent_answered", tools=tools)
        return ChatResponse(answer=answer, tools=tools)

    return router
