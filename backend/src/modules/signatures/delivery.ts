import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { recordDelivery, sendSignatureLinkByWhatsapp, type DeliveryResult } from "../stay-statement/delivery.service.js";
import { hashToken, publicAppUrl, tokenFromUrl } from "./common.js";

/** Envios pelo WhatsApp comuns às duas assinaturas (ficha de entrada e termo de consumos). */

/**
 * Depois do COMMIT da assinatura, sem segurar a resposta do hóspede: o documento assinado vai pelo WhatsApp.
 * Falha vira log e evento; a assinatura continua valendo.
 */
export function sendSignedInBackground(kind: "check_in_form" | "statement", reservationId: string, send: () => Promise<DeliveryResult>) {
  void send().catch((error: unknown) => {
    console.warn(JSON.stringify({
      event: "signed_document_send", kind, reservationId, result: "failed",
      reason: error instanceof Error ? error.message : "unknown"
    }));
    void recordDelivery(reservationId, null, kind, { status: "failed", reason: "evolution_failed" }).catch(() => undefined);
  });
}

const PENDING = {
  check_in_form: { table: "check_in_form_signatures", page: "ficha" },
  statement: { table: "stay_statement_signatures", page: "assinar" }
} as const;

/**
 * Reenvia pelo WhatsApp o link que o diálogo mostra. Só vale o token do pedido em aberto desta reserva,
 * e o endereço é refeito aqui: a recepção não manda um endereço qualquer em nome do hotel.
 */
export async function resendSignatureLink(
  document: "check_in_form" | "statement",
  actorId: string | null,
  reservationId: string,
  url: string
): Promise<DeliveryResult> {
  const token = tokenFromUrl(url);
  const pending = token
    ? await pool.query(
      `SELECT 1 FROM ${PENDING[document].table}
       WHERE reservation_id = $1 AND token_hash = $2 AND status = 'pending' AND expires_at > now()`,
      [reservationId, hashToken(token)]
    )
    : null;
  if (!pending?.rowCount) {
    throw new HttpError(409, "Este link não é o pedido de assinatura em aberto desta reserva. Gere um novo link.");
  }
  // O endereço sai do servidor: do texto recebido só vale o token.
  return sendSignatureLinkByWhatsapp(actorId, reservationId, `${publicAppUrl()}/${PENDING[document].page}/${token}`, document);
}

