/** Situação de um documento da reserva (ficha de entrada, termo de consumos), como a linha mostra. */
export interface DocumentStatus {
  text: string;
  /** ok: assinado · pending: falta assinar ou aguardando · muted: nada a assinar. */
  tone: "ok" | "pending" | "muted";
  /** Texto completo para o title (o motivo do "não assinou" pode ser longo). */
  title?: string;
}

const SIGNED_AT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
});

/** "19/12, 17:10" no fuso do hotel. */
export function signedAtLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : SIGNED_AT.format(date);
}
