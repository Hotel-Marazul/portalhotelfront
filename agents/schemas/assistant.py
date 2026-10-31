from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AssistantPlan(StrictModel):
    operation: Literal["reservation_detail", "reservation_list", "whatsapp_conversation", "hotel_policy", "quick_reply_draft", "help"]
    period: Literal["screen", "today", "tomorrow"] = "screen"
    dateField: Literal["checkIn", "checkOut"] = "checkIn"
    status: list[Literal["Pendente", "Confirmada", "EmAndamento", "Concluída", "Cancelada"]] = Field(default_factory=list, max_length=5)


class Context(StrictModel):
    screen: str = Field(max_length=40)
    hasSelection: bool
    hasConversation: bool = False
    filters: dict[str, str | list[str]] = Field(default_factory=dict, max_length=8)


class HistoryItem(StrictModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=2000)


class PlanRequest(StrictModel):
    question: str = Field(min_length=1, max_length=2000)
    context: Context
    history: list[HistoryItem] = Field(default_factory=list, max_length=6)
    hotelToday: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    timezone: str = Field(max_length=64)


class ReservationFact(StrictModel):
    key: str = Field(max_length=10)
    status: str = Field(max_length=30)
    checkIn: str = Field(max_length=10)
    checkOut: str = Field(max_length=10)
    room: str = Field(max_length=20)
    guests: int = Field(ge=1, le=101)
    detailsPending: bool


class PolicyFact(StrictModel):
    key: str = Field(max_length=60)
    value: str = Field(max_length=2000)


class ConversationFact(StrictModel):
    readingAvailable: bool
    triageStatus: str = Field(max_length=20)
    outcome: str | None = Field(default=None, max_length=40)
    intent: str | None = Field(default=None, max_length=60)
    checkIn: str | None = Field(default=None, max_length=10)
    checkOut: str | None = Field(default=None, max_length=10)
    adults: int | None = Field(default=None, ge=0, le=100)
    childrenAges: list[int] = Field(default_factory=list, max_length=20)
    requests: list[str] = Field(default_factory=list, max_length=10)
    missingFields: list[str] = Field(default_factory=list, max_length=10)
    summary: str = Field(default="", max_length=250)


class AnswerRequest(PlanRequest):
    conversation: ConversationFact | None = None
    operation: AssistantPlan
    reservations: list[ReservationFact] = Field(default_factory=list, max_length=25)
    policies: list[PolicyFact] = Field(default_factory=list, max_length=5)
    total: int = Field(ge=0)
    truncated: bool
    sourceKeys: list[str] = Field(default_factory=list, max_length=26)


class QuickReplyDraft(StrictModel):
    shortcut: str = Field(min_length=2, max_length=40, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=1, max_length=4000)


class AssistantAnswer(StrictModel):
    quickReplyDraft: QuickReplyDraft | None = None
    answer: str = Field(min_length=1, max_length=1600)
    sourceKeys: list[str] = Field(default_factory=list, max_length=26)
