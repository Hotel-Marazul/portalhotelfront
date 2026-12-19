import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { env } from "../../config/env.js";
import { pool, query } from "../../db/client.js";
import { createEvolutionClient, EvolutionError } from "./evolution-client.js";
import { ensureConversation } from "./ingestion.service.js";
import { phoneVariants } from "./phone.js";

/**
 * Mensagens do sistema (link de assinatura, extrato) para o telefone do cliente.
 * Entram na conversa como automáticas: não tiram a conversa de "aguardando",
 * não contam como resposta da recepção e não são reenviadas como texto.
 */
export type SystemSendResult =
  | { status: "sent"; messageId: string }
  | { status: "skipped"; reason: SystemSkipReason }
  | { status: "failed"; reason: "evolution_failed" };

export type SystemSkipReason = "whatsapp_disabled" | "whatsapp_disconnected" | "no_phone";

export const SYSTEM_SEND_REASON_LABEL: Record<SystemSkipReason | "evolution_failed", string> = {
  whatsapp_disabled: "O WhatsApp do portal está desligado.",
  whatsapp_disconnected: "O número do WhatsApp está desconectado.",
  no_phone: "O cliente não tem telefone no cadastro.",
  evolution_failed: "O WhatsApp não aceitou o envio. Tente de novo."
};

interface Recipient {
  clientId: string;
  phoneE164: string | null;
}

type Payload =
  | { kind: "text"; text: string }
  | { kind: "document"; caption: string; fileName: string; base64: string };

async function resolveContact(client: PoolClient, recipient: Recipient & { phoneE164: string }) {
  // Com e sem o nono dígito: o contato pode ter chegado pela Evolution no formato antigo.
  const variants = phoneVariants(recipient.phoneE164);
  const known = await client.query<{ id: string; phone_e164: string | null; remote_jid: string }>(
    `SELECT id, phone_e164, remote_jid FROM whatsapp_contacts
     WHERE client_id = $1 OR phone_e164 = ANY($2::text[])
     ORDER BY (client_id = $1) DESC, updated_at DESC
     LIMIT 1`,
    [recipient.clientId, variants.length > 0 ? variants : [recipient.phoneE164]]
  );
  if (known.rows[0]) return known.rows[0];
  const created = await client.query<{ id: string; phone_e164: string | null; remote_jid: string }>(
    `INSERT INTO whatsapp_contacts (id, remote_jid, phone_e164, push_name, client_id, linked_at)
     VALUES ($1, $2, $3, '', $4, now())
     ON CONFLICT (remote_jid) DO UPDATE SET updated_at = now()
     RETURNING id, phone_e164, remote_jid`,
    [randomUUID(), `${recipient.phoneE164.replace(/\D/g, "")}@s.whatsapp.net`, recipient.phoneE164, recipient.clientId]
  );
  return created.rows[0];
}

export type OpenClientConversationResult =
  | { status: "ok"; conversationId: string }
  | { status: "client_not_found" }
  | { status: "no_phone" };

/**
 * Conversa do WhatsApp do cliente, achada pelo telefone do cadastro. Cria contato e
 * conversa vazios quando o cliente nunca escreveu; não manda nada ao cliente.
 */
export async function openClientConversation(clientId: string, userId: string): Promise<OpenClientConversationResult> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const found = await db.query<{ fone_e164: string | null }>(
      "SELECT fone_e164 FROM clients WHERE id = $1 AND active LIMIT 1",
      [clientId]
    );
    if (!found.rows[0]) {
      await db.query("ROLLBACK");
      return { status: "client_not_found" };
    }
    const phoneE164 = found.rows[0].fone_e164;
    if (!phoneE164) {
      await db.query("ROLLBACK");
      return { status: "no_phone" };
    }
    const contact = await resolveContact(db, { clientId, phoneE164 });
    // Achado só pelo telefone e ainda sem cliente: a recepção acabou de apontar quem é.
    await db.query(
      `UPDATE whatsapp_contacts
       SET client_id = $1, linked_at = now(), linked_by_user_id = $3, updated_at = now()
       WHERE id = $2 AND client_id IS NULL`,
      [clientId, contact.id, userId]
    );
    const conversation = await ensureConversation(db, contact.id);
    await db.query("COMMIT");
    return { status: "ok", conversationId: conversation.id };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

/** Por que o envio nem começa (WhatsApp desligado, desconectado, cliente sem telefone), ou null. */
export async function systemSendSkipReason(phoneE164: string | null): Promise<SystemSkipReason | null> {
  if (!env.WHATSAPP_ENABLED || !env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY) return "whatsapp_disabled";
  if (!phoneE164) return "no_phone";
  const state = await query<{ connection_state: string }>(
    "SELECT connection_state FROM whatsapp_instances WHERE name = $1 LIMIT 1",
    [env.EVOLUTION_INSTANCE]
  );
  return state[0]?.connection_state === "open" ? null : "whatsapp_disconnected";
}

export async function sendSystemMessage(recipient: Recipient, payload: Payload, actorId: string | null): Promise<SystemSendResult> {
  const skip = await systemSendSkipReason(recipient.phoneE164);
  if (skip || !recipient.phoneE164) return { status: "skipped", reason: skip ?? "no_phone" };

  // O corpo é exatamente o que a Evolution ecoa (texto ou legenda): o eco casa com esta mensagem pendente.
  const body = payload.kind === "text" ? payload.text : payload.caption;
  const messageId = randomUUID();
  let destination = recipient.phoneE164;
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const contact = await resolveContact(db, { ...recipient, phoneE164: recipient.phoneE164 });
    destination = contact.phone_e164 ?? contact.remote_jid;
    const conversation = await ensureConversation(db, contact.id);
    await db.query(
      `INSERT INTO whatsapp_messages
         (id, conversation_id, episode_id, direction, origin, media_type, body, status, sent_at, sent_by_user_id, media_meta, automatic)
       VALUES ($1, $2, $3, 'outbound', 'system', $4, $5, 'sending', now(), $6, $7::jsonb, TRUE)`,
      [messageId, conversation.id, conversation.current_episode_id, payload.kind === "text" ? "text" : "document", body, actorId,
        payload.kind === "document" ? JSON.stringify({ fileName: payload.fileName, mimetype: "application/pdf" }) : null]
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }

  try {
    const evolution = createEvolutionClient();
    const sent = payload.kind === "text"
      ? await evolution.sendText(destination, payload.text)
      : await evolution.sendDocument(destination, {
        base64: payload.base64, fileName: payload.fileName, mimetype: "application/pdf", caption: payload.caption
      });
    await completeSystemSend(messageId, sent.providerMessageId);
    return { status: "sent", messageId };
  } catch (error) {
    const reason = error instanceof EvolutionError ? error.reason : "send_failed";
    await pool.query("UPDATE whatsapp_messages SET status = 'failed', failure_reason = $2 WHERE id = $1 AND status = 'sending'", [messageId, reason]);
    // Diz qual envio do sistema caiu e por quê (status da Evolution), sem destino nem conteúdo.
    console.warn(JSON.stringify({
      event: "whatsapp_system_send", messageId, kind: payload.kind, result: "failed", reason,
      statusCode: error instanceof EvolutionError ? error.statusCode ?? null : null
    }));
    return { status: "failed", reason: "evolution_failed" };
  }
}

/** Grava o id do provedor. Se o eco já chegou como outra linha, ela vira a mensagem do sistema. */
async function completeSystemSend(messageId: string, providerMessageId: string) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const echo = await db.query<{ id: string }>(
      "SELECT id FROM whatsapp_messages WHERE provider_message_id = $1 AND id <> $2 FOR UPDATE",
      [providerMessageId, messageId]
    );
    if (echo.rows[0]) {
      await db.query(
        `UPDATE whatsapp_messages echo
         SET origin = 'system', automatic = TRUE, sent_by_user_id = mine.sent_by_user_id, media_meta = COALESCE(echo.media_meta, mine.media_meta)
         FROM whatsapp_messages mine WHERE echo.id = $1 AND mine.id = $2`,
        [echo.rows[0].id, messageId]
      );
      await db.query("DELETE FROM whatsapp_messages WHERE id = $1", [messageId]);
    } else {
      await db.query(
        "UPDATE whatsapp_messages SET provider_message_id = $2, status = CASE WHEN status = 'sending' THEN 'sent' ELSE status END, failure_reason = NULL WHERE id = $1",
        [messageId, providerMessageId]
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
