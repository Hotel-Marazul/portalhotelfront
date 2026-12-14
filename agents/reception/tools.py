"""Ferramentas do agente da recepção (add-reception-assistant-agent).

Cada ferramenta chama uma consulta interna do backend com o token da pergunta, que vem
em `run_context.dependencies` e nunca entra no prompt nem nas mensagens do modelo.
"""
from __future__ import annotations

import json
import time
from typing import Any

import httpx
from agno.run import RunContext

from app.logger import log_event
from app.settings import settings


async def _call(run_context: RunContext, tool: str, path: str, body: dict[str, Any]) -> str:
    deps = run_context.dependencies or {}
    http: httpx.AsyncClient = deps["http"]
    started = time.monotonic()
    try:
        response = await http.post(
            f"{settings.backend_internal_url}/internal/assistant-tools{path}",
            json=body,
            headers={"Authorization": f"Bearer {deps['tool_token']}", "X-API-Key": settings.agents_api_key},
            timeout=15.0,
        )
    except httpx.HTTPError as error:
        log_event("assistant_tool_failed", tool=tool, error_type=type(error).__name__)
        return json.dumps({"error": "A consulta ao sistema falhou. Tente de novo."}, ensure_ascii=False)
    duration_ms = round((time.monotonic() - started) * 1000)
    if response.status_code != 200:
        log_event("assistant_tool_failed", tool=tool, status=response.status_code, durationMs=duration_ms)
        try:
            message = str(response.json().get("message", ""))[:200]
        except ValueError:
            message = ""
        return json.dumps({"error": message or "A consulta não pôde ser feita."}, ensure_ascii=False)
    return response.text


async def check_availability(run_context: RunContext, check_in: str, check_out: str | None = None, guests: int = 1) -> str:
    """Lista os quartos livres, por categoria, para uma noite ou um período.

    Args:
        check_in: data de entrada no formato AAAA-MM-DD.
        check_out: data de saída no formato AAAA-MM-DD. Vazio = uma noite (saída no dia seguinte).
        guests: quantidade de pessoas no quarto (padrão 1).
    """
    body: dict[str, Any] = {"checkIn": check_in, "guests": guests}
    if check_out:
        body["checkOut"] = check_out
    return await _call(run_context, "availability", "/availability", body)


async def day_overview(run_context: RunContext, date: str) -> str:
    """Entradas, saídas e hospedados de uma data (AAAA-MM-DD). Para hoje, também quartos a limpar e em manutenção.

    Args:
        date: a data no formato AAAA-MM-DD.
    """
    return await _call(run_context, "day", "/day", {"date": date})


async def find_reservations(run_context: RunContext, name: str) -> str:
    """Procura reservas pelo nome do hóspede titular (parte do nome serve).

    Args:
        name: nome ou parte do nome do titular.
    """
    return await _call(run_context, "search", "/reservations/search", {"name": name})


async def open_reservation(run_context: RunContext) -> str:
    """Detalhes da reserva que a recepção está vendo na tela agora."""
    return await _call(run_context, "open_reservation", "/reservations/open", {})


RECEPTION_TOOLS = [check_availability, day_overview, find_reservations, open_reservation]
