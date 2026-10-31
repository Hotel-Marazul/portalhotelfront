import { query } from "../../db/client.js";
import { clientBodySchema } from "../clients/clients.schema.js";
import { z } from "zod";

export const bookingDecisionSchema = z.object({
  category: z.object({ id: z.string().uuid(), name: z.string().max(120) }).nullable(),
  mealPlan: z.enum(["breakfast", "half_board"]).nullable(),
  reservationName: z.string().max(120).nullable(),
  city: z.string().max(120).nullable()
});

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function requestValue(requests: string[], labels: string[]): string | null {
  const values = requests.flatMap((request) => {
    const colon = request.indexOf(":");
    if (colon < 0 || !labels.includes(normalize(request.slice(0, colon)))) return [];
    const value = request.slice(colon + 1).trim();
    return value ? [value] : [];
  });
  // Conflicting extractions are unresolved rather than an arbitrary choice.
  return new Set(values.map(normalize)).size === 1 ? values[0] : null;
}

function categoryKey(value: string): string {
  return normalize(value).replace(/^(?:suite|apartamento|categoria)\s+/, "").replace(/^s\s+luxo$/, "super luxo");
}

export function bookingDecisions(requests: string[], categories: Array<{ id: string; name: string }>) {
  const categoryName = requestValue(requests, ["categoria", "categoria escolhida"]);
  const matches = categoryName ? categories.filter((category) => categoryKey(category.name) === categoryKey(categoryName)) : [];
  const meal = requestValue(requests, ["alimentacao", "regime"]);
  const mealKey = meal ? normalize(meal) : "";
  const mealPlan = ["cafe da manha", "somente cafe da manha", "so cafe", "cafe"].includes(mealKey)
    ? "breakfast" as const
    : ["meia pensao", "cafe da manha e janta", "cafe e janta"].includes(mealKey) ? "half_board" as const : null;
  return {
    category: matches.length === 1 ? { id: matches[0].id, name: matches[0].name } : null,
    mealPlan,
    reservationName: requestValue(requests, ["nome da reserva", "cadastro", "nome do cadastro"]),
    city: requestValue(requests, ["cidade"])
  };
}

// Local-only identity handling. This DTO is added to the authenticated detail,
// never to reading.facts (which can be forwarded to the model for suggestions).
export async function conversationCpfEvidence(conversationId: string) {
  const messages = await query<{ id: string; body: string }>(
    `SELECT id, body FROM whatsapp_messages
     WHERE conversation_id = $1 AND direction = 'inbound' AND body ~* '\\mcpf\\M'
     ORDER BY sent_at DESC, id DESC LIMIT 10`,
    [conversationId]
  );
  for (const message of messages) {
    if (/\b(?:chave\s*(?:do\s*)?pix|dados\s+banc[aá]rios|cpf\s+do\s+(?:pagador|benefici[aá]rio))\b/i.test(message.body)) continue;
    const match = message.body.match(/\bcpf\b\s*(?:[:=\-]\s*)?(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/i);
    if (!match) continue;
    const digits = match[1].replace(/\D/g, "");
    return {
      masked: `***.***.***-${digits.slice(-2)}`,
      status: clientBodySchema.shape.cpf.safeParse(match[1]).success ? "received" as const : "invalid" as const,
      messageId: message.id
    };
  }
  return null;
}
