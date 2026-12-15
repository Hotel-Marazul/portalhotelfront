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


def _suggestion(parts: list[dict]) -> dict:
    return {"parts": parts, "basis": ["tabela de preços", "disponibilidade"]}


def test_suggestion_cut_at_sentence_end() -> None:
    from whatsapp.suggest import QUOTE_MAX_CHARS, normalize_suggestion_output

    long_text = (
        "Olá, Ana! Para esse período temos o Simples só café por R$ 1.120,00 e o Standard só café por R$ 1.186,00. "
        "Também há meia pensão em todas as categorias, com valores um pouco maiores que os de só café. "
        "Se preferir, posso enviar as demais opções de Luxo e Super Luxo. "
    ) * 2
    assert len(long_text) > QUOTE_MAX_CHARS
    result = normalize_suggestion_output(_suggestion([{"text": long_text}, {"text": "[categoria desejada]", "gap": True}]))
    text = "".join(part.text for part in result.parts)
    assert len(text) <= QUOTE_MAX_CHARS
    assert text.rstrip().endswith((".", "?", "!"))
    assert "R$ 1.186,00." in text
    assert all(not part.gap or part.text == "[categoria desejada]" for part in result.parts)


def test_suggestion_short_text_keeps_gap_whole() -> None:
    from whatsapp.suggest import normalize_suggestion_output

    result = normalize_suggestion_output(
        _suggestion([{"text": "Para quantas pessoas seria? Também confirme "}, {"text": "[horário de chegada]", "gap": True}])
    )
    assert [part.text for part in result.parts] == ["Para quantas pessoas seria? Também confirme ", "[horário de chegada]"]


def test_suggestion_gap_dropped_when_it_does_not_fit() -> None:
    from whatsapp.suggest import SUGGESTION_MAX_CHARS, normalize_suggestion_output

    first = "Temos disponibilidade para esse período. " * 4
    result = normalize_suggestion_output(_suggestion([{"text": first + "Informe "}, {"text": "[categoria e regime desejados]", "gap": True}]))
    text = "".join(part.text for part in result.parts)
    assert len(text) <= SUGGESTION_MAX_CHARS
    assert "[" not in text
    assert text.endswith(".")


def test_suggestion_without_sentence_end_uses_plain_cut() -> None:
    from whatsapp.suggest import SUGGESTION_MAX_CHARS, normalize_suggestion_output

    result = normalize_suggestion_output(_suggestion([{"text": "a" * 400}]))
    assert len(result.parts[0].text) == SUGGESTION_MAX_CHARS


QUOTE_BLOCKS = (
    "Olá, Ana! Para 18 a 20/12 (2 diárias), temos Simples e Standard.\n\n"
    "*Simples · só café*\nCasal R$ 440,00\n+ criança de 11 anos R$ 80,00\n= R$ 520,00 por diária\n*Total: R$ 1.040,00*\n\n"
    "*Standard · só café*\nCasal R$ 473,00\n+ criança de 11 anos R$ 80,00\n= R$ 553,00 por diária\n*Total: R$ 1.106,00*\n\n"
    "Qual opção prefere?"
)


def test_quote_in_blocks_keeps_lines_and_bold() -> None:
    from whatsapp.suggest import QUOTE_MAX_CHARS, SUGGESTION_MAX_CHARS, normalize_suggestion_output

    assert SUGGESTION_MAX_CHARS < len(QUOTE_BLOCKS) <= QUOTE_MAX_CHARS
    result = normalize_suggestion_output(_suggestion([{"text": QUOTE_BLOCKS}]))
    assert "".join(part.text for part in result.parts) == QUOTE_BLOCKS


def test_long_quote_is_cut_after_a_whole_option() -> None:
    from whatsapp.suggest import QUOTE_MAX_CHARS, normalize_suggestion_output

    extra = "\n+ adulto adicional R$ 120,00\n+ criança de 2 anos não paga\n+ criança de 4 anos R$ 100,00 por estadia"
    long_quote = QUOTE_BLOCKS.replace("R$ 80,00\n", f"R$ 80,00{extra}\n")
    assert len(long_quote) > QUOTE_MAX_CHARS
    text = "".join(part.text for part in normalize_suggestion_output(_suggestion([{"text": long_quote}])).parts)
    # Não corta no ponto de "R$ 1." nem no meio do bloco: termina no total da primeira opção.
    assert text.endswith("*Total: R$ 1.040,00*")
    assert "Standard" not in text.split("\n\n", 1)[1]


def test_text_without_price_still_limited_to_200() -> None:
    from whatsapp.suggest import SUGGESTION_MAX_CHARS, normalize_suggestion_output

    result = normalize_suggestion_output(_suggestion([{"text": "Temos disponibilidade para esse período. " * 8}]))
    assert len("".join(part.text for part in result.parts)) <= SUGGESTION_MAX_CHARS
