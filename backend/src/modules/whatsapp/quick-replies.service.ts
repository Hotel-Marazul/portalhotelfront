import { randomUUID, createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../db/client.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/http-error.js';
import { expandTemplate, publicKnowledgeContext, type TemplateVariable, type QuickReplyUse } from './quick-replies.contract.js';

interface ReplyRow { id: string; shortcut: string; title: string; body: string; active: boolean; version: number; updatedAt: string }
export interface FactRow { id: string; key: string; title: string; value: string; visibility: 'public' | 'internal'; active: boolean; version: number; updatedAt: string }
const replyColumns = 'id, shortcut, title, body, active, version, updated_at::text AS "updatedAt"';
const factColumns = 'id, key, title, value, visibility, active, version, updated_at::text AS "updatedAt"';

export async function listLibrary(kind: 'replies' | 'facts', admin: boolean, options: { search: string; page: number; includeInactive: string }) {
  const table = kind === 'replies' ? 'whatsapp_quick_replies' : 'whatsapp_hotel_facts';
  const visible = kind === 'facts' && !admin ? " AND visibility = 'public'" : '';
  const name = kind === 'replies' ? 'shortcut' : 'key';
  const search = options.search.replace(/[\\%_]/g, '\\$&');
  const result = await pool.query<ReplyRow | FactRow>(
    `SELECT ${kind === 'replies' ? replyColumns : factColumns} FROM ${table}
     WHERE ($1::boolean OR active) ${visible}
       AND ($2 = '' OR title ILIKE '%' || $2 || '%' OR ${name} ILIKE '%' || $2 || '%')
     ORDER BY ${name} LIMIT 51 OFFSET $3`,
    [admin && options.includeInactive === '1', search, (options.page - 1) * 50]
  );
  return { items: result.rows.slice(0, 50), hasMore: result.rows.length > 50, page: options.page };
}

export async function saveReply(input: { shortcut: string; title: string; body: string; active: boolean; version?: number }, userId: string, id?: string) {
  const result = id ? await pool.query<ReplyRow>(
    `UPDATE whatsapp_quick_replies SET shortcut=$2, title=$3, body=$4, active=$5, updated_by=$6, version=version+1, updated_at=NOW()
     WHERE id=$1 AND version=$7 RETURNING ${replyColumns}`,
    [id, input.shortcut, input.title, input.body, input.active, userId, input.version]
  ) : await pool.query<ReplyRow>(
    `INSERT INTO whatsapp_quick_replies (id, shortcut, title, body, active, updated_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${replyColumns}`,
    [randomUUID(), input.shortcut, input.title, input.body, input.active, userId]
  );
  if (!result.rows[0]) throw new HttpError(409, 'O modelo mudou. Recarregue antes de salvar.');
  return result.rows[0];
}
export async function saveFact(input: { key: string; title: string; value: string; visibility: string; active: boolean; version?: number }, userId: string, id?: string) {
  const result = id ? await pool.query<FactRow>(
    `UPDATE whatsapp_hotel_facts SET key=$2, title=$3, value=$4, visibility=$5, active=$6, updated_by=$7, version=version+1, updated_at=NOW()
     WHERE id=$1 AND version=$8 RETURNING ${factColumns}`,
    [id, input.key, input.title, input.value, input.visibility, input.active, userId, input.version]
  ) : await pool.query<FactRow>(
    `INSERT INTO whatsapp_hotel_facts (id, key, title, value, visibility, active, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${factColumns}`,
    [randomUUID(), input.key, input.title, input.value, input.visibility, input.active, userId]
  );
  if (!result.rows[0]) throw new HttpError(409, 'O fato mudou. Recarregue antes de salvar.');
  return result.rows[0];
}

export async function loadPublicKnowledge(db: Pick<PoolClient, 'query'> = pool) {
  const result = await db.query<FactRow>(`SELECT ${factColumns} FROM whatsapp_hotel_facts WHERE active AND visibility='public' ORDER BY key LIMIT 31`);
  return publicKnowledgeContext(result.rows);
}

async function expansionSource(db: PoolClient, conversationId: string, replyId: string, reservationId: string | null) {
  const reply = (await db.query<ReplyRow>(`SELECT ${replyColumns} FROM whatsapp_quick_replies WHERE id=$1 AND active FOR SHARE`, [replyId])).rows[0];
  if (!reply) throw new HttpError(404, 'Modelo indisponível.');
  const contact = (await db.query<{ client_id: string | null; name: string | null }>(
    `SELECT c.client_id, COALESCE(NULLIF(trim(cl.full_name),''), NULLIF(trim(c.push_name),'')) AS name
     FROM whatsapp_conversations w JOIN whatsapp_contacts c ON c.id=w.contact_id
     LEFT JOIN clients cl ON cl.id=c.client_id WHERE w.id=$1 FOR SHARE OF w, c`, [conversationId])).rows[0];
  if (!contact) throw new HttpError(404, 'Conversa não encontrada.');
  const values: Partial<Record<TemplateVariable, string>> = {};
  if (contact.name) values.nome = contact.name.split(/\s+/)[0];
  let reservation: { room: string | null; check_in: string; check_out: string; fingerprint: string } | undefined;
  if (reservationId) {
    reservation = (await db.query<{ room: string | null; check_in: string; check_out: string; fingerprint: string }>(
      `SELECT rm.number::text AS room, r.check_in_date::text AS check_in, r.check_out_date::text AS check_out,
              md5(row_to_json(r)::text || COALESCE(rm.number::text,'')) AS fingerprint
       FROM reservations r LEFT JOIN rooms rm ON rm.id=r.room_id
       WHERE r.id=$1 AND r.client_id=$2 FOR SHARE OF r`, [reservationId, contact.client_id])).rows[0];
    if (!reservation) throw new HttpError(404, 'Reserva indisponível para esta conversa.');
    if (reservation.room) values.quarto = reservation.room;
    const format = (date: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: env.HOTEL_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T12:00:00Z` : date));
    values.entrada = format(reservation.check_in);
    values.saida = format(reservation.check_out);
  }
  const facts = (await db.query<FactRow>(`SELECT ${factColumns} FROM whatsapp_hotel_facts WHERE active AND visibility='public' AND key = ANY($1::text[]) ORDER BY key FOR SHARE`, [['endereco', 'link_mapa', 'chave_pix', 'horario_entrada', 'horario_saida']])).rows;
  const keys = ['endereco', 'link_mapa', 'chave_pix', 'horario_entrada', 'horario_saida'] as const;
  for (const key of keys) { const fact = facts.find(f => f.key === key); if (fact) values[key] = fact.value; }
  const expanded = expandTemplate(reply.body, values);
  if (expanded.text.length > 4096) throw new HttpError(422, 'O modelo expandido excede 4.096 caracteres.');
  const relevant = facts.filter(f => reply.body.includes(`{${f.key}}`)).map(f => [f.key, f.version]);
  const snapshot = createHash('sha256').update(JSON.stringify({ version: reply.version, values, reservation: reservation?.fingerprint, relevant })).digest('hex');
  return { ...expanded, snapshot, version: reply.version };
}

export async function expandQuickReply(conversationId: string, replyId: string, userId: string, reservationId: string | null) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Limpeza limitada ao usuário; rascunhos expiram após um dia, sem histórico de conteúdo.
    await db.query('DELETE FROM whatsapp_quick_reply_expansions WHERE user_id=$1 AND expires_at < NOW()', [userId]);
    await db.query('SELECT id FROM whatsapp_conversations WHERE id=$1 FOR UPDATE', [conversationId]);
    const source = await expansionSource(db, conversationId, replyId, reservationId);
    const expansionId = randomUUID();
    await db.query(`INSERT INTO whatsapp_quick_reply_expansions (id, conversation_id, user_id, reply_id, reservation_id, snapshot, gaps)
      VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`, [expansionId, conversationId, userId, replyId, reservationId, source.snapshot, JSON.stringify(source.gaps)]);
    await db.query('COMMIT');
    return { expansionId, parts: source.parts, text: source.text, gaps: source.gaps, version: source.version, reservationId };
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}

/** Executado dentro da transação de envio, antes de gravar/chamar Evolution. */
export async function validateQuickReplyUses(db: PoolClient, conversationId: string, userId: string, text: string, uses: QuickReplyUse[]) {
  for (const use of uses) {
    const row = (await db.query<{ reply_id: string; reservation_id: string | null; snapshot: string; gaps: TemplateVariable[] }>(
      `SELECT reply_id, reservation_id, snapshot, gaps FROM whatsapp_quick_reply_expansions
       WHERE id=$1 AND conversation_id=$2 AND user_id=$3 AND expires_at > NOW() FOR SHARE`, [use.expansionId, conversationId, userId])).rows[0];
    if (!row) throw new HttpError(409, 'A prévia expirou ou não pertence a esta conversa. Insira o modelo novamente.');
    const source = await expansionSource(db, conversationId, row.reply_id, row.reservation_id);
    if (source.snapshot !== row.snapshot) throw new HttpError(409, 'Os dados do modelo mudaram. Insira o modelo novamente.');
    if (row.gaps.some(key => !use.fillings[key]?.trim() || text.includes(`[completar ${key}]`))) {
      throw new HttpError(422, 'Complete os campos pendentes da resposta rápida.');
    }
  }
}
