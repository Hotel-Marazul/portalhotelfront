from fastapi import APIRouter, Depends, HTTPException

from app.whatsapp_router import require_api_key
from schemas.assistant import AnswerRequest, AssistantAnswer, AssistantPlan, PlanRequest
from tools.prompt_loader import load_prompt
from whatsapp.model_client import ModelClient, OpenAIModelClient
from app.logger import log_event


def create_assistant_router(model_client: ModelClient | None = None) -> APIRouter:
    router = APIRouter(prefix="/assistant", dependencies=[Depends(require_api_key)])

    async def complete(payload, schema, prompt):
        try:
            client = model_client or OpenAIModelClient()
            result = await client.complete(
                system_prompt=load_prompt(prompt),
                payload=payload.model_dump(mode="json"),
                response_model=schema,
                temperature=0.1,
            )
            return schema.model_validate(result)
        except Exception as error:
            cause = error.__cause__ or error
            status = getattr(cause, "status_code", None)
            # Só classificação técnica: nunca pergunta, resposta ou corpo do provedor.
            log_event("assistant_model_failed", operation=prompt,
                      error_type=type(cause).__name__,
                      status=status if isinstance(status, int) else None)
            raise HTTPException(status_code=502, detail="Não foi possível consultar a IA agora.") from None

    @router.post("/plan", response_model=AssistantPlan)
    async def plan(payload: PlanRequest):
        return await complete(payload, AssistantPlan, "assistant_plan.md")

    @router.post("/answer", response_model=AssistantAnswer)
    async def answer(payload: AnswerRequest):
        return await complete(payload, AssistantAnswer, "assistant_answer.md")

    return router
