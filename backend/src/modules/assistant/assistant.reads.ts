import { query } from "../../db/client.js";
import { getReservationDetailById, listReservationsRead } from "../reservations/reservations.routes.js";
import { loadPublicKnowledge } from "../whatsapp/quick-replies.service.js";
import { formatHotelDate } from "../../utils/reservation.js";
import { HttpError } from "../../utils/http-error.js";
import { sanitizeAssistantText, type AssistantContext, type AssistantPlan, type AssistantSource } from "./assistant.contract.js";

type Reservation = NonNullable<Awaited<ReturnType<typeof getReservationDetailById>>>;
export function reservationFact(reservation: Pick<Reservation, "id" | "status" | "checkInDate" | "checkOutDate" | "room" | "guests" | "detailsPending">, key: string) {
  return { key, status: reservation.status, checkIn: formatHotelDate(new Date(reservation.checkInDate)),
    checkOut: formatHotelDate(new Date(reservation.checkOutDate)), room: reservation.room?.displayNumber ?? "Sem quarto",
    guests: 1 + reservation.guests.length, detailsPending: Boolean(reservation.detailsPending) };
}

export function assistantFilters(context: AssistantContext, plan: AssistantPlan, today: string) {
  const filters = { ...context.filters };
  if (plan.status.length) filters.status = filters.status ? filters.status.filter(s => plan.status.includes(s)) : plan.status;
  if (plan.period !== "screen") {
    const date = new Date(`${today}T12:00:00Z`);
    if (plan.period === "tomorrow") date.setUTCDate(date.getUTCDate() + 1);
    const day = date.toISOString().slice(0, 10);
    // Uma pergunta explicitamente sobre hoje/amanhã substitui só o período;
    // seleção de quarto, busca e status continuam valendo.
    delete filters.checkInFrom; delete filters.checkInTo; delete filters.checkOutFrom; delete filters.checkOutTo;
    if (plan.dateField === "checkIn") { filters.checkInFrom = day; filters.checkInTo = day; }
    else { filters.checkOutFrom = day; filters.checkOutTo = day; }
  }
  return filters;
}

interface ConversationReading {
  triage_status: string; outcome: string | null; reading_id: string | null;
  intent: string | null; check_in: string | null; check_out: string | null; adults: number | null;
  children_ages: number[] | null; requests: string[] | null; missing_fields: string[] | null; headline: string | null;
}
function safeReadingText(text: string) {
  // A leitura é contexto consultivo; detalhes financeiros e identificação não entram no modelo.
  if (/R\$|\b(?:BRL|USD|pix|pagamento|pago|paga|dep[oó]sito|banc[aá]rio|cart[aã]o|cpf|cnpj|senha|token|comprovante|sinal|saldo)\b/i.test(text)) {
    return "[Detalhe financeiro ou identificação omitido]";
  }
  return sanitizeAssistantText(text).slice(0, 250);
}

export async function readAssistantFacts(context: AssistantContext, plan: AssistantPlan, today: string, observedAt: string) {
  const sources: AssistantSource[] = [];
  const reservations: ReturnType<typeof reservationFact>[] = [];
  const policies: Array<{ key: string; value: string }> = [];
  const filters = assistantFilters(context, plan, today);
  let total = 0;
  let conversation: { readingAvailable: boolean; triageStatus: string; outcome: string | null; intent: string | null; checkIn: string | null; checkOut: string | null; adults: number | null; childrenAges: number[]; requests: string[]; missingFields: string[]; summary: string } | undefined;
  const addReservation = (reservation: Awaited<ReturnType<typeof listReservationsRead>>["items"][number]) => {
    const key = `r${reservations.length + 1}`;
    reservations.push(reservationFact(reservation, key));
    sources.push({ key, title: sanitizeAssistantText(`Reserva · ${reservation.client?.name ?? "Hóspede"} · ${reservation.room?.name ?? "sem quarto"}`).slice(0, 180),
      href: `/reservas?reserva=${reservation.id}`, observedAt });
  };
  if (plan.operation === "whatsapp_conversation") {
    if (context.screen !== "whatsapp" || !context.whatsappConversationId) throw new HttpError(400, "Abra uma conversa do WhatsApp para consultar sua leitura.");
    const rows = await query<ConversationReading>(`SELECT c.triage_status, e.outcome, r.id AS reading_id,
      r.intent, r.check_in::text AS check_in, r.check_out::text AS check_out, r.adults,
      r.children_ages, r.requests, r.missing_fields, r.headline
      FROM whatsapp_conversations c
      LEFT JOIN whatsapp_ai_readings r ON r.id=c.current_reading_id AND r.conversation_id=c.id
      LEFT JOIN whatsapp_episodes e ON e.id=c.current_episode_id
      WHERE c.id=$1 LIMIT 1`, [context.whatsappConversationId]);
    const reading = rows[0];
    if (!reading) throw new HttpError(404, "Esta conversa não está disponível.");
    conversation = { readingAvailable: Boolean(reading.reading_id), triageStatus: reading.triage_status,
      outcome: reading.outcome, intent: reading.intent, checkIn: reading.check_in, checkOut: reading.check_out,
      adults: reading.adults, childrenAges: (reading.children_ages ?? []).slice(0, 20),
      requests: (reading.requests ?? []).slice(0, 10).map(safeReadingText),
      missingFields: (reading.missing_fields ?? []).slice(0, 10).map(safeReadingText), summary: safeReadingText(reading.headline ?? "") };
    sources.push({ key: "wa", title: "Leitura da conversa aberta no WhatsApp", href: `/whatsapp?c=${context.whatsappConversationId}`, observedAt });
  } else if (plan.operation === "reservation_detail") {
    if (!context.reservationId) throw new HttpError(400, "Abra uma reserva para consultar seus detalhes.");
    const reservation = await getReservationDetailById(context.reservationId);
    if (!reservation) throw new HttpError(404, "Esta reserva não está disponível.");
    addReservation(reservation); total = 1;
  } else if (plan.operation === "reservation_list") {
    if (context.screen !== "reservas" && plan.period === "screen") throw new HttpError(400, "Abra a Agenda ou informe se deseja consultar hoje ou amanhã.");
    const list = filters.status?.length === 0 ? { items: [], total: 0 } : await listReservationsRead({ ...filters, page: 1, pageSize: 25 });
    list.items.forEach(addReservation); total = list.total;
    sources.unshift({ key: "list", title: `${total} reservas nos filtros consultados`, href: "/reservas", observedAt });
  } else if ((plan.operation === "hotel_policy" || plan.operation === "quick_reply_draft")) {
    const knowledge = await loadPublicKnowledge();
    for (const fact of knowledge.facts.filter(f => !/pix|pagamento|banc|senha|password|token|cpf|cnpj/i.test(`${f.key} ${f.value}`)).slice(0, 5)) {
      policies.push({ key: fact.key, value: sanitizeAssistantText(fact.value).slice(0, 2000) });
    }
    if (policies.length) sources.push({ key: "policy", title: "Informações públicas do hotel", href: "/whatsapp/base", observedAt });
  }
  return { ...(conversation ? { conversation } : {}), reservations, policies, total, truncated: total > reservations.length, sources, filters };
}
