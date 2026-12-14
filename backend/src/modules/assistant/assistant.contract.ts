import { quickReplyBodySchema } from "../whatsapp/quick-replies.contract.js";
import { z } from "zod";
import { normalizeReservationDateInput } from "../../utils/reservation.js";

const status = z.enum(["Pendente", "Confirmada", "EmAndamento", "Concluída", "Cancelada"]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => normalizeReservationDateInput(v, "checkIn") !== null);
export const filtersSchema = z.object({
  status: z.array(status).max(5).optional(), search: z.string().trim().max(100).optional(),
  roomId: z.string().uuid().optional(), checkInFrom: day.optional(), checkInTo: day.optional(),
  checkOutFrom: day.optional(), checkOutTo: day.optional()
}).strict();
export const contextSchema = z.object({
  screen: z.enum(["reservas", "dashboard", "gestao", "cliente", "quarto", "categoria", "whatsapp", "outros"]),
  revision: z.string().min(1).max(80), reservationId: z.string().uuid().optional(), whatsappConversationId: z.string().uuid().optional(),
  filters: filtersSchema.default({})
}).strict().superRefine((v, ctx) => {
  if (v.whatsappConversationId && v.screen !== "whatsapp") ctx.addIssue({ code: "custom", message: "Conversa inválida para esta tela." });
  if (v.reservationId && v.screen !== "reservas") ctx.addIssue({ code: "custom", message: "Seleção inválida para esta tela." });
  for (const [a, b] of [[v.filters.checkInFrom, v.filters.checkInTo], [v.filters.checkOutFrom, v.filters.checkOutTo]]) {
    if (a && b && a > b) ctx.addIssue({ code: "custom", message: "Intervalo de datas inválido." });
  }
});
export const messageSchema = z.object({
  requestId: z.string().uuid(), conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000), context: contextSchema
}).strict();
export const planSchema = z.object({
  operation: z.enum(["reservation_detail", "reservation_list", "whatsapp_conversation", "hotel_policy", "quick_reply_draft", "help"]),
  period: z.enum(["screen", "today", "tomorrow"]).default("screen"),
  dateField: z.enum(["checkIn", "checkOut"]).default("checkIn"),
  status: z.array(status).max(5).default([])
}).strict();
export const quickReplyDraftSchema = quickReplyBodySchema.omit({ active: true });
export const answerSchema = z.object({ quickReplyDraft: quickReplyDraftSchema.nullable().optional(), answer: z.string().min(1).max(1600), sourceKeys: z.array(z.string().max(10)).max(26) }).strict();
export type AssistantMessage = z.infer<typeof messageSchema>;
export type AssistantContext = AssistantMessage["context"];
export type AssistantPlan = z.infer<typeof planSchema>;
export interface AssistantSource { key: string; title: string; href: string; observedAt: string }
export interface AssistantResponse {
  conversationId: string; requestId: string; contextRevision: string; answer: string;
  quickReplyDraft?: z.infer<typeof quickReplyDraftSchema>;
  sources: AssistantSource[]; consultedFilters: z.infer<typeof filtersSchema>; truncated: boolean;
}

export function sanitizeAssistantText(text: string): string {
  return text
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[documento omitido]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[documento omitido]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email omitido]")
    .replace(/(?:\+?55[\s-]*)?\(?\d{2}\)?[\s-]+\d{4,5}[\s-]?\d{4}\b/g, "[telefone omitido]")
    .replace(/\b(?:bearer|token|password|senha|cookie|api[_-]?key|pix)\s*[:=]\s*\S+/gi, "[credencial omitida]");
}

// Cartões da resposta (add-reception-assistant-agent): montados pelo backend a partir do
// que as ferramentas devolveram. O texto do modelo nunca cria quarto, id ou valor.
export interface AssistantRoomRef { id: string; label: string; capacity: number }
export interface AssistantReservationLine {
  id: string; guest: string; room: string; checkIn: string; checkOut: string; status: string; people: number;
  balanceDue?: number; notes?: string;
}
export type AssistantCard =
  | { kind: "availability"; checkIn: string; checkOut: string; nights: number; guests: number;
      categories: Array<{ name: string; rooms: AssistantRoomRef[] }>;
      partial: Array<{ room: AssistantRoomRef; category: string; freeNights: string[] }> }
  | { kind: "day"; date: string; isToday: boolean; arrivals: AssistantReservationLine[]; departures: AssistantReservationLine[];
      staying: AssistantReservationLine[]; toClean: string[]; maintenance: string[] }
  | { kind: "reservations"; title: string; items: AssistantReservationLine[]; total: number };
