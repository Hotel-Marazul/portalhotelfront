from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class HistoryItem(StrictModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=2000)


class ChatRequest(StrictModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=6)
    hotelToday: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    timezone: str = Field(max_length=64)
    screen: str = Field(max_length=40)
    hasOpenReservation: bool = False
    # Token de 2 minutos da pergunta: só vai para as ferramentas, nunca para o modelo.
    toolToken: str = Field(min_length=20, max_length=2000)


class ChatResponse(StrictModel):
    answer: str = Field(min_length=1, max_length=1600)
    tools: list[str] = Field(default_factory=list, max_length=10)
