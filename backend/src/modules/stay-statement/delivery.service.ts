import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { pool, query } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { SYSTEM_SEND_REASON_LABEL, sendSystemMessage, systemSendSkipReason, type SystemSendResult } from "../whatsapp/system-sender.js";
import { statementTermFor } from "./signature.service.js";
import { renderStatementPdf, statementFileName } from "./statement.pdf.js";
import { assertStatementAvailable, HOTEL_INFO, loadStatementData } from "./statement.service.js";

/** Resultado do envio para a tela: sempre 200, com o motivo quando não saiu. */
export interface DeliveryResult {
  status: "sent" | "skipped" | "failed";
  reason?: string;
}

export function toDelivery(result: SystemSendResult): DeliveryResult {
  return result.status === "sent" ? { status: "sent" } : { status: result.status, reason: SYSTEM_SEND_REASON_LABEL[result.reason] };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: env.HOTEL_TIMEZONE, day: "2-digit", month: "2-digit" });

export async function recipientOf(reservationId: string) {
  const [row] = await query<{ client_id: string; fone_e164: string | null }>(
    "SELECT r.client_id, c.fone_e164 FROM reservations r JOIN clients c ON c.id = r.client_id WHERE r.id = $1",
    [reservationId]
  );
  if (!row) throw new HttpError(404, "Reserva não encontrada.");
  return { clientId: row.client_id, phoneE164: row.fone_e164 };
}

export type DeliveryKind = "statement" | "signature_link" | "check_in_form" | "check_in_form_link";

export async function recordDelivery(reservationId: string, actorId: string | null, kind: DeliveryKind, result: SystemSendResult) {
  await pool.query(
    `INSERT INTO reservation_events (id, reservation_id, actor_type, actor_id, action, next_state, reason)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      randomUUID(), reservationId, actorId ? "user" : "system", actorId,
      result.status === "sent" ? `${kind}_whatsapp_sent` : `${kind}_whatsapp_failed`,
      JSON.stringify({ status: result.status, ...(result.status === "sent" ? {} : { reason: result.reason }) }),
      result.status === "sent" ? null : SYSTEM_SEND_REASON_LABEL[result.reason]
    ]
  );
}

/** Extrato em PDF pelo WhatsApp do hotel, com o termo como está agora. Nunca lança por falha de envio. */
export async function sendStatementByWhatsapp(actorId: string | null, reservationId: string): Promise<DeliveryResult> {
  const data = await loadStatementData(reservationId, await statementTermFor(reservationId));
  assertStatementAvailable(data);
  const recipient = await recipientOf(reservationId);
  // Sem como enviar, nem gera o PDF: só registra o motivo.
  const skip = await systemSendSkipReason(recipient.phoneE164);
  if (skip) {
    const skipped: SystemSendResult = { status: "skipped", reason: skip };
    await recordDelivery(reservationId, actorId, "statement", skipped);
    return toDelivery(skipped);
  }
  const pdf = await renderStatementPdf(data);
  const caption = `Extrato da sua estadia no ${HOTEL_INFO.name}: quarto ${data.room.label}, de ${day(data.checkInDate)} a ${day(data.checkOutDate)}.`;
  let result: SystemSendResult;
  try {
    result = await sendSystemMessage(recipient, { kind: "document", caption, fileName: statementFileName(data), base64: pdf.toString("base64") }, actorId);
  } catch (error) {
    console.error("[stay-statement] envio do extrato falhou", { reservationId, error: error instanceof Error ? error.message : "unknown" });
    result = { status: "failed", reason: "evolution_failed" };
  }
  await recordDelivery(reservationId, actorId, "statement", result);
  return toDelivery(result);
}

const LINK_PURPOSE = {
  statement: "conferir os consumos da sua estadia no {hotel} e assinar o termo",
  check_in_form: "conferir os dados da sua ficha de entrada no {hotel} e assinar"
} as const;

/** Link de assinatura pelo WhatsApp, quando ligado. Sem WhatsApp a recepção usa o QR code. */
export async function sendSignatureLinkByWhatsapp(
  actorId: string | null,
  reservationId: string,
  url: string,
  document: keyof typeof LINK_PURPOSE = "statement"
): Promise<DeliveryResult> {
  const recipient = await recipientOf(reservationId);
  const [holder] = await query<{ full_name: string }>(
    "SELECT c.full_name FROM reservations r JOIN clients c ON c.id = r.client_id WHERE r.id = $1",
    [reservationId]
  );
  const first = holder?.full_name.trim().split(/\s+/)[0] ?? "";
  const purpose = LINK_PURPOSE[document].replace("{hotel}", HOTEL_INFO.name);
  const text = `Olá${first ? `, ${first}` : ""}! Para ${purpose}, abra o link:\n${url}\nO link vale por 24 horas.`;
  let result: SystemSendResult;
  try {
    result = await sendSystemMessage(recipient, { kind: "text", text }, actorId);
  } catch (error) {
    console.error("[stay-statement] envio do link falhou", { reservationId, document, error: error instanceof Error ? error.message : "unknown" });
    result = { status: "failed", reason: "evolution_failed" };
  }
  if (result.status !== "skipped") {
    await recordDelivery(reservationId, actorId, document === "statement" ? "signature_link" : "check_in_form_link", result);
  }
  return toDelivery(result);
}
