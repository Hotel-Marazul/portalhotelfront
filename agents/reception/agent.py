"""Agente Agno da recepção (add-reception-assistant-agent)."""
from __future__ import annotations

import asyncio
import json
import logging
import os
from typing import Any, Callable

import httpx

# Antes de importar o Agno: telemetria desligada (sairia com nomes de hóspedes).
os.environ.setdefault("AGNO_TELEMETRY", "false")

from agno.agent import Agent  # noqa: E402
from agno.models.message import Message  # noqa: E402
from agno.models.openai import OpenAIResponses  # noqa: E402
from agno.run.base import RunStatus  # noqa: E402

from app.settings import settings  # noqa: E402
from reception.tools import RECEPTION_TOOLS  # noqa: E402
from schemas.assistant import ChatRequest  # noqa: E402
from tools.prompt_loader import load_prompt  # noqa: E402

# Argumentos das ferramentas têm nomes de hóspedes: o log do Agno fica só em avisos.
for name in ("agno", "agno-team", "agno-workflow"):
    logging.getLogger(name).setLevel(logging.WARNING)

AGENT_TIMEOUT_SECONDS = 50
TOOL_CALL_LIMIT = 4


class AssistantConfigurationError(RuntimeError):
    pass


def create_model() -> OpenAIResponses:
    if not settings.openai_api_key:
        raise AssistantConfigurationError("IA não configurada.")
    effort = settings.whatsapp_ai_reasoning_effort
    # Com raciocínio, o modelo recusa temperature (400 unsupported_parameter).
    return OpenAIResponses(
        id=settings.whatsapp_ai_model,
        api_key=settings.openai_api_key,
        reasoning_effort=effort,
        temperature=None if effort else 0.1,
    )


def build_agent(model: Any) -> Agent:
    return Agent(
        model=model,
        name="Assistente da recepção",
        instructions=load_prompt("reception_assistant.md"),
        tools=list(RECEPTION_TOOLS),
        tool_call_limit=TOOL_CALL_LIMIT,
        telemetry=False,
        debug_mode=False,
        markdown=False,
    )


def _messages(request: ChatRequest) -> list[Message]:
    context = {
        "hotelToday": request.hotelToday,
        "timezone": request.timezone,
        "screen": request.screen,
        "hasOpenReservation": request.hasOpenReservation,
    }
    history = [Message(role=item.role, content=item.text) for item in request.history]
    question = f"Contexto: {json.dumps(context, ensure_ascii=False)}\n\nPergunta: {request.question}"
    return [*history, Message(role="user", content=question)]


async def run_reception_agent(
    request: ChatRequest,
    *,
    model_factory: Callable[[], Any] = create_model,
    http: httpx.AsyncClient | None = None,
) -> tuple[str, list[str]]:
    agent = build_agent(model_factory())
    client = http or httpx.AsyncClient()
    try:
        output = await asyncio.wait_for(
            agent.arun(
                _messages(request),
                dependencies={"tool_token": request.toolToken, "http": client},
                add_dependencies_to_context=False,
            ),
            timeout=AGENT_TIMEOUT_SECONDS,
        )
    finally:
        if http is None:
            await client.aclose()
    # O Agno não lança o erro do modelo: devolve status de erro com a mensagem no conteúdo.
    if output.status != RunStatus.completed:
        raise RuntimeError("O agente terminou sem resposta completa.")
    answer = (output.content if isinstance(output.content, str) else "").strip()
    if not answer:
        raise RuntimeError("O agente não respondeu.")
    tools = [tool.tool_name for tool in (output.tools or []) if tool.tool_name]
    return answer[:1600], tools
