import json
import sys
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openai import AsyncOpenAI

sys.path.append(str(Path(__file__).resolve().parents[1]))
from agno.models.openai import OpenAIResponses  # noqa: E402

from app.assistant_router import create_assistant_router  # noqa: E402
from app.settings import settings  # noqa: E402
from reception.agent import TOOL_CALL_LIMIT, build_agent  # noqa: E402

TOKEN = "tool-token-" + "s" * 40


def response(output):
    return {
        "id": "resp_1", "object": "response", "created_at": 1, "status": "completed", "model": "fake",
        "output": output, "parallel_tool_calls": True, "tool_choice": "auto", "tools": [],
        "usage": {"input_tokens": 1, "output_tokens": 1, "total_tokens": 2,
                  "input_tokens_details": {"cached_tokens": 0}, "output_tokens_details": {"reasoning_tokens": 0}},
    }


def text(value):
    return response([{"type": "message", "id": "m1", "role": "assistant", "status": "completed",
                      "content": [{"type": "output_text", "text": value, "annotations": []}]}])


def call(name, arguments):
    return response([{"type": "function_call", "id": "fc_1", "call_id": "call_1", "name": name,
                      "arguments": json.dumps(arguments), "status": "completed"}])


class FakeOpenAI:
    """Responses API falsa: devolve as respostas na ordem e guarda o que recebeu."""

    def __init__(self, *replies, status=200):
        self.replies = list(replies)
        self.status = status
        self.bodies = []

    def handler(self, request):
        self.bodies.append(json.loads(request.content))
        if self.status != 200:
            return httpx.Response(self.status, json={"error": {"message": "falhou", "type": "server_error"}})
        return httpx.Response(200, json=self.replies.pop(0))

    def factory(self):
        client = AsyncOpenAI(api_key="test", max_retries=0,
                             http_client=httpx.AsyncClient(transport=httpx.MockTransport(self.handler)))
        return OpenAIResponses(id="fake", async_client=client, reasoning_effort="medium")


class FakeBackend:
    def __init__(self, status=200, body=None):
        self.requests = []
        self.status = status
        self.body = body if body is not None else {"checkIn": "2027-01-05", "freeRoomsTotal": 1,
                                                   "freeRooms": [{"category": "Simples", "rooms": ["102 (até 2)"]}]}

    def handler(self, request):
        self.requests.append(request)
        return httpx.Response(self.status, json=self.body)

    def client(self):
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handler))


def payload(**extra):
    return {"question": "Quais quartos tenho disponíveis para 5 de janeiro?", "hotelToday": "2026-12-14",
            "timezone": "America/Sao_Paulo", "screen": "reservas", "toolToken": TOKEN, **extra}


def api(model, backend):
    app = FastAPI()
    app.include_router(create_assistant_router(model.factory, backend.client()))
    return TestClient(app)


def test_chat_requires_the_service_key():
    model, backend = FakeOpenAI(), FakeBackend()
    assert api(model, backend).post("/assistant/chat", json=payload()).status_code == 401
    assert model.bodies == [] and backend.requests == []


def test_agent_calls_the_backend_tool_and_never_shows_the_token_to_the_model():
    model = FakeOpenAI(call("check_availability", {"check_in": "2027-01-05"}), text("Na noite de 05/01/2027 há 1 quarto livre: 102 (Simples)."))
    backend = FakeBackend()
    reply = api(model, backend).post("/assistant/chat", json=payload(history=[{"role": "user", "text": "oi"}, {"role": "assistant", "text": "Olá"}]),
                                     headers={"X-API-Key": settings.agents_api_key})
    assert reply.status_code == 200, reply.text
    assert reply.json() == {"answer": "Na noite de 05/01/2027 há 1 quarto livre: 102 (Simples).", "tools": ["check_availability"]}

    [request] = backend.requests
    assert request.url.path == "/internal/assistant-tools/availability"
    assert request.headers["authorization"] == f"Bearer {TOKEN}"
    assert request.headers["x-api-key"] == settings.agents_api_key
    assert json.loads(request.content) == {"checkIn": "2027-01-05", "guests": 1}

    sent = json.dumps(model.bodies)
    assert TOKEN not in sent and settings.agents_api_key not in sent
    first = model.bodies[0]
    assert first["reasoning"] == {"effort": "medium"} and "temperature" not in first
    roles = [item.get("role") for item in first["input"] if "role" in item]
    assert roles == ["developer", "user", "assistant", "user"]
    assert "2026-12-14" in first["input"][-1]["content"]
    assert {tool["name"] for tool in first["tools"]} == {"check_availability", "day_overview", "find_reservations", "open_reservation"}


def test_backend_refusal_goes_back_to_the_model_as_an_error_message():
    model = FakeOpenAI(call("find_reservations", {"name": "Maria"}), text("Não consegui consultar agora."))
    backend = FakeBackend(status=401, body={"message": "Acesso negado."})
    reply = api(model, backend).post("/assistant/chat", json=payload(), headers={"X-API-Key": settings.agents_api_key})
    assert reply.status_code == 200
    tool_output = [item for item in model.bodies[1]["input"] if item.get("type") == "function_call_output"][0]["output"]
    assert json.loads(tool_output) == {"error": "Acesso negado."}


def test_model_failure_is_a_502_without_provider_details():
    model, backend = FakeOpenAI(status=500), FakeBackend()
    reply = api(model, backend).post("/assistant/chat", json=payload(), headers={"X-API-Key": settings.agents_api_key})
    assert reply.status_code == 502
    assert reply.json() == {"detail": "Não foi possível consultar a IA agora."}
    assert backend.requests == []


def test_agent_settings_keep_telemetry_off_and_tool_calls_bounded():
    agent = build_agent(FakeOpenAI().factory())
    assert agent.telemetry is False and agent.debug_mode is False
    assert agent.tool_call_limit == TOOL_CALL_LIMIT == 4
    assert agent.db is None


def test_request_contract_rejects_unknown_fields():
    model, backend = FakeOpenAI(), FakeBackend()
    reply = api(model, backend).post("/assistant/chat", json=payload(role="admin"), headers={"X-API-Key": settings.agents_api_key})
    assert reply.status_code == 422
    assert model.bodies == []
