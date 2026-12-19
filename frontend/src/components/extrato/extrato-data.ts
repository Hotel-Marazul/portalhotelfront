import { signedAtLabel, type DocumentStatus } from "../reserva/documento-status.ts";

/** Situações da reserva em que o extrato existe (mesma regra do backend). */
export const STATEMENT_STATUSES = ["EmAndamento", "Concluída"];

export function canUseStatement(status: string): boolean {
  return STATEMENT_STATUSES.includes(status);
}

/** Nome do arquivo vindo do Content-Disposition, ou um padrão. */
export function fileNameFromDisposition(header: string | null | undefined, fallback = "extrato.pdf"): string {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header ?? "");
  if (!match) return fallback;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim();
  }
}

/** Situação do termo de consumos, como o backend devolve. */
export type SignatureState =
  | { state: "not_required" }
  | { state: "none" }
  | { state: "pending"; expiresAt: string }
  | { state: "signed"; signedAt: string }
  | { state: "declined"; reason: string; declinedAt: string }
  | { state: "stale" };

/** Situação do termo de consumos na linha "Extrato e termo". Sem consumo não há termo. */
export function termStatus(signature: SignatureState | null, consumptionsTotal: number): DocumentStatus | null {
  if (consumptionsTotal <= 0) return { text: "Sem consumo, sem termo", tone: "muted" };
  switch (signature?.state) {
    case undefined: return null;
    case "signed": return { text: `Termo assinado em ${signedAtLabel(signature.signedAt)}`, tone: "ok" };
    case "pending": return { text: "Aguardando assinatura do termo", tone: "pending" };
    case "declined": return { text: "Hóspede não assinou o termo", tone: "pending", title: `Motivo: ${signature.reason}` };
    case "stale": return { text: "Consumo mudou: assinar de novo", tone: "pending" };
    case "not_required": return { text: "Sem consumo, sem termo", tone: "muted" };
    default: return { text: "Termo não assinado", tone: "pending" };
  }
}

/** Resultado de um envio pelo WhatsApp do hotel (o backend responde sempre 200). */
export interface DeliveryResult {
  status: "sent" | "skipped" | "failed";
  reason?: string;
}

/** Aviso curto para a recepção depois de um envio. */
export function deliveryMessage(result: DeliveryResult | null | undefined, what: "extrato" | "link" | "ficha"): { tone: "success" | "warning"; text: string } | null {
  if (!result) return null;
  const [noun, sent] = what === "extrato" ? ["Extrato", "enviado"] : what === "ficha" ? ["Ficha", "enviada"] : ["Link", "enviado"];
  if (result.status === "sent") return { tone: "success", text: `${noun} ${sent} pelo WhatsApp.` };
  return { tone: "warning", text: `${noun} não ${sent} pelo WhatsApp: ${result.reason ?? "tente de novo."}` };
}

/** Check-out com consumo sem termo válido: o backend responde 409 com este código. */
export function signatureRequiredTotal(error: unknown): number | null {
  const response = (error as { response?: { status?: number; data?: { details?: { code?: unknown; consumptionsTotal?: unknown } } } })?.response;
  if (response?.status !== 409 || response.data?.details?.code !== "CONSUMPTIONS_SIGNATURE_REQUIRED") return null;
  const total = Number(response.data.details.consumptionsTotal);
  return Number.isFinite(total) ? total : 0;
}

/** Antes do check-out: o termo ainda falta (nunca pedido, aguardando ou desatualizado)? */
export function termMissing(state: SignatureState | null): boolean {
  return state?.state === "none" || state?.state === "pending" || state?.state === "stale";
}

export function validWaiverReason(reason: string): boolean {
  const trimmed = reason.trim();
  return trimmed.length >= 3 && trimmed.length <= 300;
}
