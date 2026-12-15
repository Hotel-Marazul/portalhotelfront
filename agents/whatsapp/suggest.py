from __future__ import annotations

import re

from typing import Any

from pydantic import BaseModel

from schemas.whatsapp import SuggestionRequest, SuggestionResponse
from tools.prompt_loader import load_prompt
from tools.retrieval import RetrievalPipeline
from whatsapp.model_client import ModelClient
from whatsapp.clock import hotel_clock_context


def _dump(value: SuggestionResponse | dict[str, Any]) -> dict[str, Any]:
    if isinstance(value, BaseModel):
        return value.model_dump(by_alias=True, mode="json")
    return dict(value)


SUGGESTION_MAX_CHARS = 200
# Orçamento detalhado (diária base, adicionais, diária total e total) precisa de mais espaço.
QUOTE_MAX_CHARS = 450
_SENTENCE_END = (".", "?", "!")
# Fim de frase ou de bloco: pontuação seguida de espaço/fim (não o ponto de "R$ 1.040,00")
# ou fim de linha. No orçamento em blocos, o corte cai no fim de uma opção, nunca no meio.
_CUT_POINT = re.compile(r"[.?!](?=\s|$)|(?<=\d)\*(?=\n|$)")


def _fit_parts(parts: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    """Corta no fim da última frase que caiba; trecho gap entra inteiro ou sai."""
    if sum(len(part["text"]) for part in parts) <= limit:
        return parts
    kept: list[dict[str, Any]] = []
    used = 0
    for part in parts:
        if used + len(part["text"]) > limit:
            break
        kept.append(part)
        used += len(part["text"])
    best: list[dict[str, Any]] | None = None
    # Procura, do fim para o começo, o último ponto de corte que termina uma frase.
    for index in range(len(parts) - 1, -1, -1):
        part = parts[index]
        before = sum(len(item["text"]) for item in parts[:index])
        if before > limit:
            continue
        if part["gap"]:
            continue
        room = limit - before
        # Procura no texto inteiro: o fim da janela não conta como fim de frase.
        cuts = [match.end() for match in _CUT_POINT.finditer(part["text"]) if match.end() <= room]
        if cuts:
            best = [*parts[:index], {"text": part["text"][: cuts[-1]], "gap": False}]
            break
        if before and parts[index - 1]["text"].rstrip().endswith(_SENTENCE_END):
            best = list(parts[:index])
            break
    if best:
        return [item for item in best if item["text"].strip()]
    if kept:
        return kept
    first = parts[0]
    return [{"text": first["text"][:limit], "gap": False}] if not first["gap"] else []


def normalize_suggestion_output(value: SuggestionResponse | dict[str, Any]) -> SuggestionResponse:
    data = _dump(value)
    parts: list[dict[str, Any]] = []
    for raw_part in data.get("parts", [])[:20]:
        gap = bool(raw_part.get("gap", False))
        text = str(raw_part.get("text", ""))
        if gap:
            text = f"[{text.strip('[]')[:58]}]"
        if text:
            parts.append({"text": text, "gap": gap})
    has_price = any("R$" in part["text"] for part in parts)
    data["parts"] = _fit_parts(parts, QUOTE_MAX_CHARS if has_price else SUGGESTION_MAX_CHARS)
    data["basis"] = [str(item)[:120] for item in data.get("basis", [])[:4]]
    return SuggestionResponse.model_validate(data)


async def suggest(
    request: SuggestionRequest,
    client: ModelClient,
    retrieval: RetrievalPipeline,
) -> SuggestionResponse:
    payload = request.model_dump(by_alias=True, mode="json")
    payload.update(hotel_clock_context(request.timezone))
    query = " ".join(
        [
            request.reading.intent,
            " ".join(request.reading.requests),
            request.guest_first_name or "",
        ]
    ).strip()
    retrieved = retrieval.retrieve(query or "atendimento hotel")
    payload["retrievedPolicies"] = retrieved.context
    payload["messages"] = [
        {
            "direction": message["direction"],
            "text": message["text"],
            "sentAt": message["sentAt"],
            "media": message["media"],
        }
        for message in payload["messages"]
    ]
    payload["hotelAlreadyReplied"] = any(message["direction"] == "outbound" for message in payload["messages"])
    result = await client.complete(
        system_prompt=load_prompt("whatsapp_suggest.md"),
        payload=payload,
        response_model=SuggestionResponse,
        temperature=0.4,
    )
    return normalize_suggestion_output(result)
