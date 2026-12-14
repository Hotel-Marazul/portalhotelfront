export type AssistantScreen = "reservas" | "dashboard" | "gestao" | "cliente" | "quarto" | "categoria" | "whatsapp" | "outros";
export interface AssistantFilters {
  status?: string[]; search?: string; roomId?: string;
  checkInFrom?: string; checkInTo?: string; checkOutFrom?: string; checkOutTo?: string;
}
export interface ScreenContext { screen: AssistantScreen; reservationId?: string; whatsappConversationId?: string; filters: AssistantFilters }
export interface RequestContext extends ScreenContext { revision: string }
// Cartões montados pelo backend com o que as ferramentas do agente devolveram.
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
export interface AssistantReply {
  conversationId: string; requestId: string; contextRevision: string; answer: string; cards: AssistantCard[];
}

const LABELS: Record<AssistantScreen, string> = { reservas: "Agenda", dashboard: "Hoje", gestao: "Gestão",
  cliente: "Hóspedes", quarto: "Quartos", categoria: "Tarifas", whatsapp: "WhatsApp", outros: "PortalHotel" };
export function screenContext(pathname: string): ScreenContext {
  const segment = pathname.split("/")[1];
  return { screen: Object.hasOwn(LABELS, segment) ? segment as AssistantScreen : "outros", filters: {} };
}
export function contextLabel(context: ScreenContext) {
  if (context.whatsappConversationId) return `WhatsApp · ${context.whatsappConversationId.slice(0, 8).toUpperCase()}`;
  return context.reservationId ? `Reserva ${context.reservationId.slice(0, 8).toUpperCase()}` : LABELS[context.screen];
}
export function contextRevision(context: ScreenContext): string {
  const sorted = { screen: context.screen, reservationId: context.reservationId, whatsappConversationId: context.whatsappConversationId,
    filters: Object.fromEntries(Object.entries(context.filters).sort(([a], [b]) => a.localeCompare(b))) };
  let hash = 2166136261;
  for (const char of JSON.stringify(sorted)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 2027-01-05 → 05/01 (ou 05/01/2027 com o ano). */
export function shortDate(value: string, withYear = false) {
  if (!DAY.test(value)) return value;
  const [year, month, day] = value.split("-");
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

/** Atalho "Nova reserva": abre o modal com quarto e datas; quem salva é a recepção. */
export function newReservationHref(roomId: string, checkIn: string, checkOut: string): string | null {
  if (!UUID.test(roomId) || !DAY.test(checkIn) || !DAY.test(checkOut) || checkOut <= checkIn) return null;
  return `/reservas?${new URLSearchParams({ nova: "1", quarto: roomId, entrada: checkIn, saida: checkOut })}`;
}

export function reservationHref(id: string): string | null {
  return UUID.test(id) ? `/reservas?reserva=${id}` : null;
}

/** Noites livres seguidas viram um período: [05, 06] → entrada 05, saída 07. */
export function firstFreeStretch(nights: string[]): { checkIn: string; checkOut: string } | null {
  const sorted = [...nights].filter((night) => DAY.test(night)).sort();
  if (!sorted.length) return null;
  const next = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  let end = sorted[0];
  for (const night of sorted.slice(1)) { if (night !== next(end)) break; end = night; }
  return { checkIn: sorted[0], checkOut: next(end) };
}
