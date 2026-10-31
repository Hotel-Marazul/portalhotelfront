export interface QuickReply { id: string; shortcut: string; title: string; body: string; active: boolean; version: number; updatedAt: string }
export interface HotelFact { id: string; key: string; title: string; value: string; visibility: 'public' | 'internal'; active: boolean; version: number; updatedAt: string }
export interface QuickExpansion {
  expansionId: string; text: string; parts: Array<{ text: string; gap: boolean; key?: string }>; gaps: string[]; version: number; reservationId: string | null;
}
export interface SlashToken { start: number; end: number; search: string }
export function slashToken(text: string, cursor: number): SlashToken | null {
  const match = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(text.slice(0, cursor));
  return match ? { start: cursor - match[1].length - 1, end: cursor, search: match[1] } : null;
}
export function replaceSlashToken(text: string, token: Pick<SlashToken, 'start' | 'end'>, replacement: string) {
  return text.slice(0, token.start) + replacement + text.slice(token.end);
}
export function fillQuickReply(source: Pick<QuickExpansion, 'parts' | 'gaps'>, fillings: Record<string, string>) {
  return { text: source.parts.map(p => p.gap && p.key ? fillings[p.key]?.trim() || p.text : p.text).join(''), pending: source.gaps.filter(k => !fillings[k]?.trim()) };
}
