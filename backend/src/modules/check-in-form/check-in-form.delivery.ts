import { env } from "../../config/env.js";
import { recipientOf, recordDelivery, toDelivery, type DeliveryResult } from "../stay-statement/delivery.service.js";
import { HOTEL_INFO } from "../stay-statement/hotel-info.js";
import { sendSystemMessage, systemSendSkipReason, type SystemSendResult } from "../whatsapp/system-sender.js";
import { checkInFormFileName, renderCheckInFormPdf } from "./check-in-form.pdf.js";
import { loadCheckInFormForPdf } from "./check-in-form.service.js";

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: env.HOTEL_TIMEZONE, day: "2-digit", month: "2-digit" });

/** Ficha em PDF pelo WhatsApp do hotel, como está agora (assinada, não assinada ou em branco). Nunca lança por falha de envio. */
export async function sendCheckInFormByWhatsapp(actorId: string | null, reservationId: string): Promise<DeliveryResult> {
  const { content, term } = await loadCheckInFormForPdf(reservationId);
  const recipient = await recipientOf(reservationId);
  const skip = await systemSendSkipReason(recipient.phoneE164);
  if (skip) {
    const skipped: SystemSendResult = { status: "skipped", reason: skip };
    await recordDelivery(reservationId, actorId, "check_in_form", skipped);
    return toDelivery(skipped);
  }
  const pdf = await renderCheckInFormPdf(content, term);
  const signed = term.kind === "signed" ? " assinada" : "";
  const caption = `Ficha de entrada${signed} no ${HOTEL_INFO.name}: quarto ${content.room.label}, de ${day(content.checkInDate)} a ${day(content.checkOutDate)}.`;
  let result: SystemSendResult;
  try {
    result = await sendSystemMessage(recipient, { kind: "document", caption, fileName: checkInFormFileName(content), base64: pdf.toString("base64") }, actorId);
  } catch (error) {
    console.error("[check-in-form] envio da ficha falhou", { reservationId, error: error instanceof Error ? error.message : "unknown" });
    result = { status: "failed", reason: "evolution_failed" };
  }
  await recordDelivery(reservationId, actorId, "check_in_form", result);
  return toDelivery(result);
}
