export type AssistantScreen = "reservas" | "dashboard" | "gestao" | "cliente" | "quarto" | "categoria" | "whatsapp" | "outros";
export interface AssistantFilters {
  status?: string[]; search?: string; roomId?: string;
  checkInFrom?: string; checkInTo?: string; checkOutFrom?: string; checkOutTo?: string;
}
export interface ScreenContext { screen: AssistantScreen; reservationId?: string; whatsappConversationId?: string; filters: AssistantFilters }
export interface RequestContext extends ScreenContext { revision: string }
export interface AssistantReply {
  quickReplyDraft?: { shortcut: string; title: string; body: string };
  conversationId: string; requestId: string; contextRevision: string; answer: string;
  sources: Array<{ key: string; title: string; href: string; observedAt: string }>;
  consultedFilters: AssistantFilters; truncated: boolean;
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
export function filterLabel(filters: AssistantFilters): string {
  return [filters.checkInFrom && `Entrada: ${filters.checkInFrom}${filters.checkInTo ? ` a ${filters.checkInTo}` : " em diante"}`,
    filters.checkOutFrom && `Saída: ${filters.checkOutFrom}${filters.checkOutTo ? ` a ${filters.checkOutTo}` : " em diante"}`,
    !filters.checkInFrom && filters.checkInTo && `Entrada até ${filters.checkInTo}`,
    !filters.checkOutFrom && filters.checkOutTo && `Saída até ${filters.checkOutTo}`,
    filters.status && `Status: ${filters.status.join(", ") || "nenhum selecionado"}`,
    filters.search && `Busca: ${filters.search}`, filters.roomId && "Quarto filtrado"].filter(Boolean).join(" · ");
}

// Links vêm do backend, mas a navegação também valida a allowlist no browser.
export function safeSourceHref(href: string): string | null {
  return /^\/whatsapp\?c=[0-9a-f-]{36}$/i.test(href) || href === "/reservas" || href === "/whatsapp/base" || /^\/reservas\?reserva=[0-9a-f-]{36}$/i.test(href) ? href : null;
}
