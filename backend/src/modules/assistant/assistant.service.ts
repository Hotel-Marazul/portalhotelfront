import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { HttpError } from "../../utils/http-error.js";
import { formatHotelDate } from "../../utils/reservation.js";
import type { AuthUser } from "../../types/auth.js";
import { agentReplySchema, sanitizeAssistantText, type AssistantCard, type AssistantMessage, type AssistantResponse } from "./assistant.contract.js";
import { AssistantSessions } from "./assistant.sessions.js";
import { signToolToken } from "./assistant.tool-token.js";
import { beginTurn, endTurn } from "./assistant.turns.js";

export function assistantAvailable() { return env.ASSISTANT_ENABLED && Boolean(env.AGENTS_API_URL && env.AGENTS_API_KEY); }

/** Erro com o motivo para o log `assistant_turn` (agents fora, IA falhou, resposta recusada). */
export class AssistantFailure extends HttpError {
  constructor(readonly reason: string, message = "Não foi possível consultar o assistente agora.", status = 502) { super(status, message); }
}

async function callAgent(payload: unknown, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(`${env.AGENTS_API_URL}/assistant/chat`, {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": env.AGENTS_API_KEY! },
      body: JSON.stringify(payload), signal
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AssistantFailure("agents_unreachable");
  }
  // 502 do agents = a IA (OpenAI) falhou; o motivo técnico fica no log do agents.
  if (!response.ok) throw new AssistantFailure(`agents_http_${response.status}`);
  return response.json() as Promise<unknown>;
}

// Os cartões repetidos (o agente às vezes consulta duas vezes a mesma coisa) aparecem uma vez.
function uniqueCards(cards: AssistantCard[]) {
  const seen = new Set<string>();
  return cards.filter((card) => {
    const key = JSON.stringify(card);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(-4);
}

export function createAssistantService(dependencies = { call: callAgent, now: () => new Date() }) {
  const sessions = new AssistantSessions(() => dependencies.now().getTime(), env.ASSISTANT_DAILY_LIMIT);
  return async (user: AuthUser, input: AssistantMessage, signal: AbortSignal): Promise<{ response: AssistantResponse; tools: string[] }> => {
    const today = formatHotelDate(dependencies.now());
    const { revision: _revision, ...scope } = input.context;
    const session = sessions.acquire(user.id, user.role, input.conversationId, JSON.stringify(scope), today);
    const turnId = randomUUID();
    // A reserva aberta vai no turno: o modelo nunca escolhe o id.
    const turn = beginTurn({ id: turnId, userId: user.id, role: user.role, today,
      ...(scope.screen === "reservas" && scope.reservationId ? { reservationId: scope.reservationId } : {}) });
    try {
      signal.throwIfAborted();
      const question = sanitizeAssistantText(input.message);
      const parsed = agentReplySchema.safeParse(await dependencies.call({
        question, history: session.history.slice(-6), hotelToday: today, timezone: env.HOTEL_TIMEZONE,
        screen: scope.screen, hasOpenReservation: Boolean(turn.reservationId),
        toolToken: signToolToken({ userId: user.id, role: user.role, turnId })
      }, signal));
      signal.throwIfAborted();
      if (!parsed.success) throw new AssistantFailure("invalid_agent_reply");
      const reply = parsed.data;
      // Valores ficam nos cartões, montados aqui; o texto do modelo não cota.
      if (/R\$|\b(?:BRL|USD)\b/.test(reply.answer)) throw new AssistantFailure("money_in_answer", "A resposta não pôde ser conferida. Reformule sua pergunta.");
      const answer = sanitizeAssistantText(reply.answer);
      session.history = [...session.history, { role: "user" as const, text: question }, { role: "assistant" as const, text: answer }].slice(-6);
      return {
        response: { conversationId: session.id, requestId: input.requestId, contextRevision: input.context.revision, answer, cards: uniqueCards(turn.cards) },
        tools: [...turn.calls]
      };
    } finally {
      endTurn(turnId);
      session.busy = false;
    }
  };
}

export const assistantMessage = createAssistantService();
