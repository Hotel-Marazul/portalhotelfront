import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

sys.path.append(str(Path(__file__).resolve().parents[1]))
from app.assistant_router import create_assistant_router
from app.settings import settings
from schemas.assistant import AssistantPlan, AnswerRequest


class FakeClient:
    def __init__(self):
        self.calls = []

    async def complete(self, **kwargs):
        self.calls.append(kwargs)
        if kwargs["response_model"] is AssistantPlan:
            return {"operation": "reservation_list", "period": "tomorrow", "dateField": "checkIn"}
        return {"answer": "Nenhuma chegada neste período.", "sourceKeys": []}


def client():
    fake = FakeClient()
    app = FastAPI()
    app.include_router(create_assistant_router(fake))
    return TestClient(app), fake


def payload():
    return {"question": "Quem chega amanhã?", "context": {"screen": "reservas", "hasSelection": False},
            "hotelToday": "2026-10-31", "timezone": "America/Sao_Paulo"}


def test_internal_endpoints_require_key():
    api, fake = client()
    assert api.post("/assistant/plan", json=payload()).status_code == 401
    assert fake.calls == []


def test_plan_keeps_context_and_clock_without_executable_arguments():
    api, fake = client()
    response = api.post("/assistant/plan", json=payload(), headers={"X-API-Key": settings.agents_api_key})
    assert response.status_code == 200
    assert response.json()["period"] == "tomorrow"
    assert fake.calls[0]["payload"]["hotelToday"] == "2026-10-31"
    assert fake.calls[0]["payload"]["context"]["hasSelection"] is False
    with pytest.raises(ValidationError):
        AssistantPlan.model_validate({"operation": "execute_sql", "sql": "DELETE FROM reservations"})
    with pytest.raises(ValidationError):
        AssistantPlan.model_validate({"operation": "reservation_detail", "id": "foreign-id"})


def test_answer_rejects_raw_payment_records_and_oversized_fact_batches():
    data = {**payload(), "operation": {"operation": "reservation_list"}, "total": 0, "truncated": False}
    assert AnswerRequest.model_validate(data).reservations == []
    with pytest.raises(ValidationError):
        AnswerRequest.model_validate({**data, "payments": [{"cpf": "not-allowed"}]})
    api, _ = client()
    response = api.post("/assistant/answer", json=data, headers={"X-API-Key": settings.agents_api_key})
    assert response.status_code == 200
    assert response.json()["sourceKeys"] == []
