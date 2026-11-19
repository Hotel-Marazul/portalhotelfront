import { env } from "../../config/env.js";
import { HttpError } from "../../utils/http-error.js";
import { formatHotelDate } from "../../utils/reservation.js";
import { canManage, type AuthUser } from "../../types/auth.js";
import { answerSchema, planSchema, sanitizeAssistantText, type AssistantMessage, type AssistantPlan, type AssistantResponse } from "./assistant.contract.js";
import { AssistantSessions } from "./assistant.sessions.js";
import { readAssistantFacts } from "./assistant.reads.js";

export function assistantAvailable() { return env.ASSISTANT_ENABLED && Boolean(env.AGENTS_API_URL && env.AGENTS_API_KEY); }

async function callAssistant(path: "plan" | "answer", payload: unknown, signal: AbortSignal) {
  const response = await fetch(`${env.AGENTS_API_URL}/assistant/${path}`, {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": env.AGENTS_API_KEY! },
    body: JSON.stringify(payload), signal
  });
  if (!response.ok) throw new HttpError(502, "O assistente não conseguiu responder agora. Tente novamente.");
  return response.json() as Promise<unknown>;
}

export function createAssistantService(dependencies = { call: callAssistant, read: readAssistantFacts, now: () => new Date() }) {
  const sessions = new AssistantSessions(() => dependencies.now().getTime(), env.ASSISTANT_DAILY_LIMIT);
  return async (user: AuthUser, input: AssistantMessage, signal: AbortSignal): Promise<AssistantResponse> => {
    const now = dependencies.now();
    const today = formatHotelDate(now);
    const { revision: _revision, ...scope } = input.context;
    const session = sessions.acquire(user.id, user.role, input.conversationId, JSON.stringify(scope), today);
    try {
      signal.throwIfAborted();
      const question = sanitizeAssistantText(input.message);
      const context = { screen: scope.screen, hasSelection: Boolean(scope.reservationId), hasConversation: Boolean(scope.whatsappConversationId),
        filters: Object.fromEntries(Object.entries(scope.filters).map(([k, v]) => [k, typeof v === "string" ? sanitizeAssistantText(v) : v])) };
      // IDs de registros não entram no planejador; só o backend resolve a seleção.
      const base = { question, context, history: session.history.slice(-6), hotelToday: today, timezone: env.HOTEL_TIMEZONE };
      const plan = planSchema.parse(await dependencies.call("plan", base, signal));
      signal.throwIfAborted();
      const safePlan: AssistantPlan = (plan.operation === "reservation_detail" && !scope.reservationId) || (plan.operation === "whatsapp_conversation" && !scope.whatsappConversationId) || (plan.operation === "quick_reply_draft" && !canManage(user.role)) ? { ...plan, operation: "help" } : plan;
      const facts = await dependencies.read(input.context, safePlan, today, now.toISOString());
      signal.throwIfAborted();
      const result = answerSchema.parse(await dependencies.call("answer", {
        ...base, operation: safePlan, conversation: facts.conversation ?? null, reservations: facts.reservations, policies: facts.policies,
        total: facts.total, truncated: facts.truncated, sourceKeys: facts.sources.map(s => s.key)
      }, signal));
      signal.throwIfAborted();
      if (result.sourceKeys.some(key => !facts.sources.some(source => source.key === key)) || /R\$|\b(?:BRL|USD)\b/.test(result.answer)) {
        throw new HttpError(502, "A resposta não pôde ser conferida. Reformule sua pergunta.");
      }
      const answer = sanitizeAssistantText(result.answer);
      session.history = [...session.history, { role: "user" as const, text: question }, { role: "assistant" as const, text: answer }].slice(-6);
      return { conversationId: session.id, requestId: input.requestId, contextRevision: input.context.revision,
        ...(safePlan.operation === "quick_reply_draft" && result.quickReplyDraft ? { quickReplyDraft: {
          shortcut: result.quickReplyDraft.shortcut, title: sanitizeAssistantText(result.quickReplyDraft.title), body: sanitizeAssistantText(result.quickReplyDraft.body)
        } } : {}),
        answer, sources: facts.sources, consultedFilters: facts.filters, truncated: facts.truncated };
    } finally { session.busy = false; }
  };
}

export const assistantMessage = createAssistantService();
