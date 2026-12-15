import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool, query } from "../../db/client.js";
import { recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";
import { HttpError } from "../../utils/http-error.js";

/**
 * Mesma regra no cadastro e na comparação: espaços, tabs e quebras de linha repetidos viram um
 * espaço, e as pontas saem (btrim depois, porque btrim sozinho só tira espaço).
 */
export const NORMALIZE_SQL = (expression: string) => `btrim(regexp_replace(${expression}, '\\s+', ' ', 'g'))`;

export const MAX_AUTOMATIC_REPLIES = 20;

export interface AutomaticReply {
  id: string;
  text: string;
  createdAt: string;
}

export async function listAutomaticReplies(): Promise<AutomaticReply[]> {
  return query<AutomaticReply>(
    `SELECT id, text, created_at::text AS "createdAt" FROM whatsapp_automatic_replies ORDER BY created_at, id`
  );
}

/** A mensagem enviada pelo celular é igual a uma mensagem automática cadastrada? */
export async function isAutomaticReply(client: Pick<PoolClient, "query">, body: string): Promise<boolean> {
  if (!body.trim()) return false;
  const result = await client.query<{ automatic: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM whatsapp_automatic_replies WHERE normalized_text = ${NORMALIZE_SQL("$1::text")}) AS automatic`,
    [body]
  );
  return result.rows[0]?.automatic === true;
}

const preview = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 80);

export async function addAutomaticReply(text: string, actor: AuditActor): Promise<{ reply: AutomaticReply; tagged: number }> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("LOCK TABLE whatsapp_automatic_replies IN SHARE ROW EXCLUSIVE MODE");
    const count = await db.query<{ total: number }>("SELECT COUNT(*)::int AS total FROM whatsapp_automatic_replies");
    if ((count.rows[0]?.total ?? 0) >= MAX_AUTOMATIC_REPLIES) {
      throw new HttpError(409, `Limite de ${MAX_AUTOMATIC_REPLIES} mensagens automáticas.`);
    }
    const id = randomUUID();
    const inserted = await db.query<AutomaticReply>(
      `INSERT INTO whatsapp_automatic_replies (id, text, normalized_text, created_by_user_id)
       VALUES ($1, $2, ${NORMALIZE_SQL("$2::text")}, $3)
       ON CONFLICT (normalized_text) DO NOTHING
       RETURNING id, text, created_at::text AS "createdAt"`,
      [id, text, actor.userId]
    );
    if (!inserted.rows[0]) throw new HttpError(409, "Essa mensagem automática já está cadastrada.");
    // Só a etiqueta das mensagens antigas muda; o estado das conversas fica como está.
    const tagged = await db.query(
      `UPDATE whatsapp_messages SET automatic = TRUE
       WHERE origin = 'phone' AND NOT automatic AND ${NORMALIZE_SQL("body")} = ${NORMALIZE_SQL("$1::text")}`,
      [text]
    );
    await recordAudit(db, actor, {
      action: "whatsapp_automatic_reply_added", target: { type: "whatsapp_automatic_reply", id }, details: { preview: preview(text) }
    });
    await db.query("COMMIT");
    return { reply: inserted.rows[0], tagged: tagged.rowCount ?? 0 };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export async function removeAutomaticReply(id: string, actor: AuditActor): Promise<void> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const removed = await db.query<{ text: string }>("DELETE FROM whatsapp_automatic_replies WHERE id = $1 RETURNING text", [id]);
    if (!removed.rows[0]) throw new HttpError(404, "Mensagem automática não encontrada.");
    // As mensagens já marcadas continuam "Automática": o que aconteceu não muda.
    await recordAudit(db, actor, {
      action: "whatsapp_automatic_reply_removed", target: { type: "whatsapp_automatic_reply", id }, details: { preview: preview(removed.rows[0].text) }
    });
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
