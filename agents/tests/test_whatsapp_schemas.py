from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.append(str(Path(__file__).resolve().parents[1]))

from schemas.whatsapp import (  # noqa: E402
    SuggestionResponse,
    TriageResponse,
    WhatsappMessage,
)


def test_triage_output_limits_and_marker() -> None:
    response = TriageResponse.model_validate(
        {
            "intent": "preco",
            "checkIn": None,
            "checkOut": None,
            "requests": ["estacionamento"],
            "headline": "Pergunta de preço",
            "markerText": "IA leu: pergunta de preço",
        }
    )
    assert response.intent == "preco"
    assert response.check_in is None

    with pytest.raises(ValidationError):
        TriageResponse.model_validate(
            {
                "intent": "preco",
                "headline": "ok",
                "markerText": "sem prefixo",
            }
        )

    with pytest.raises(ValidationError):
        TriageResponse.model_validate(
            {
                "intent": "preco",
                "headline": "ok",
                "markerText": "IA leu: ok",
                "requests": ["x"] * 6,
            }
        )


def test_suggestion_gap_and_total_limits() -> None:
    response = SuggestionResponse.model_validate(
        {
            "parts": [{"text": "Oi!"}, {"text": "[confirmar horário]", "gap": True}],
            "basis": ["regras do hotel", "contexto da conversa"],
        }
    )
    assert len(response.parts) == 2

    with pytest.raises(ValidationError):
        SuggestionResponse.model_validate(
            {
                "parts": [{"text": "x" * 61, "gap": True}],
                "basis": ["a", "b"],
            }
        )


def test_common_message_requires_timestamp_and_caps_text() -> None:
    message = WhatsappMessage.model_validate(
        {"direction": "inbound", "text": "oi", "sentAt": "2026-09-18T12:00:00Z", "media": None}
    )
    assert message.sent_at.date() == date(2026, 9, 18)

    with pytest.raises(ValidationError):
        WhatsappMessage.model_validate(
            {"direction": "inbound", "text": "x" * 2001, "sentAt": "2026-09-18T12:00:00Z"}
        )


@pytest.mark.parametrize("kind", ["triage", "suggestion"])
def test_conversation_context_accepts_older_confirmation_with_bounded_history(kind: str) -> None:
    from schemas.whatsapp import SuggestionRequest, TriageRequest

    messages = [
        {"direction": "outbound", "text": "31/12 até 5/1", "sentAt": "2026-10-24T13:36:00Z"},
        {"direction": "outbound", "text": "Pode ser?", "sentAt": "2026-10-24T13:36:30Z"},
        {"direction": "inbound", "text": "Sim, pode ser!", "sentAt": "2026-10-24T13:37:00Z"},
    ]
    messages.extend([
        {"direction": "inbound", "text": "Obrigada", "sentAt": "2026-10-25T13:51:00Z"}
        for _ in range(97)
    ])
    schema = TriageRequest if kind == "triage" else SuggestionRequest
    payload = {"messages": messages, "timezone": "America/Sao_Paulo"}
    if kind == "triage":
        payload["hotelToday"] = "2026-10-31"
    else:
        payload.update({"hotelName": "Hotel", "reading": {"intent": "reserva_nova"}})
    assert len(schema.model_validate(payload).messages) == 100
    with pytest.raises(ValidationError):
        schema.model_validate({**payload, "messages": [*messages, messages[-1]]})
    oversized = [dict(messages[-1], text="x" * 2000) for _ in range(5)]
    with pytest.raises(ValidationError):
        schema.model_validate({**payload, "messages": oversized})


def test_public_hotel_knowledge_contract_and_legacy_default() -> None:
    from schemas.whatsapp import SuggestionRequest
    payload = {
        'hotelName': 'Hotel',
        'reading': {'intent': 'outro'},
        'messages': [{'direction': 'inbound', 'text': 'Oi', 'sentAt': '2026-10-31T12:00:00Z'}],
    }
    legacy = SuggestionRequest.model_validate(payload)
    assert legacy.hotel_knowledge.facts == []
    payload['hotelKnowledge'] = {'facts': [{'key': 'cafe', 'value': '7h'}], 'truncated': False}
    assert SuggestionRequest.model_validate(payload).hotel_knowledge.facts[0].value == '7h'
    payload['hotelKnowledge']['facts'][0]['visibility'] = 'internal'
    with pytest.raises(ValidationError):
        SuggestionRequest.model_validate(payload)
