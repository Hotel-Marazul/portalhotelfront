import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { termText } from "./statement.pdf.js";
import { loadStatementData, statementContentHash, type StatementTerm } from "./statement.service.js";

export const SIGNATURE_LINK_HOURS = 24;
export const SIGNATURE_MAX_BYTES = 60 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const LINK_INVALID_MESSAGE = "Este link não vale mais. Peça um novo link na recepção.";

type Db = Pick<PoolClient, "query">;

export type SignatureState =
  | { state: "not_required" }
  | { state: "none" }
  | { state: "pending"; expiresAt: string }
  | { state: "signed"; signedAt: string }
  | { state: "declined"; reason: string; declinedAt: string }
  | { state: "stale" };

interface SignatureRow {
  id: string;
  reservation_id: string;
  status: "pending" | "signed" | "declined" | "revoked";
  expires_at: Date | null;
  consumptions_fingerprint: string;
  signed_at: Date | null;
  created_at: Date;
  decline_reason: string | null;
  signature_png?: Buffer | null;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function publicAppUrl(): string {
  const configured = env.APP_PUBLIC_URL ?? env.CORS_ORIGINS.split(",")[0]?.trim() ?? "http://localhost:3000";
  return configured.replace(/\/+$/, "");
}

/** Impressão dos consumos ativos: muda quando um consumo é lançado ou cancelado. Pagamento não entra. */
export async function consumptionsFingerprint(db: Db, reservationId: string) {
  const result = await db.query<{ id: string; amount: string }>(
    `SELECT id, amount::text AS amount FROM reservation_consumptions
     WHERE reservation_id = $1 AND cancelled_at IS NULL ORDER BY id`,
    [reservationId]
  );
  const totalCents = result.rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0);
  const fingerprint = createHash("sha256").update(result.rows.map((row) => `${row.id}:${row.amount}`).join("|")).digest("hex");
  return { fingerprint, count: result.rows.length, total: totalCents / 100 };
}

async function appendEvent(db: Db, input: { reservationId: string; actorId: string | null; action: string; nextState?: unknown; reason?: string }) {
  await db.query(
    `INSERT INTO reservation_events (id, reservation_id, actor_type, actor_id, action, next_state, reason)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [randomUUID(), input.reservationId, input.actorId ? "user" : "system", input.actorId, input.action,
      JSON.stringify(input.nextState ?? null), input.reason ?? null]
  );
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Assinatura ou "não assinou" que vale para os consumos de agora. */
export async function currentTermRecord(db: Db, reservationId: string, fingerprint: string) {
  const result = await db.query<SignatureRow>(
    `SELECT id, reservation_id, status, expires_at, consumptions_fingerprint, signed_at, created_at, decline_reason, signature_png
     FROM stay_statement_signatures
     WHERE reservation_id = $1 AND status IN ('signed', 'declined') AND consumptions_fingerprint = $2
     ORDER BY created_at DESC LIMIT 1`,
    [reservationId, fingerprint]
  );
  return result.rows[0] ?? null;
}

/** O que o PDF mostra no termo: assinatura válida, "não assinado" ou linha em branco. */
export async function statementTermFor(reservationId: string): Promise<StatementTerm> {
  const { fingerprint } = await consumptionsFingerprint(pool, reservationId);
  const record = await currentTermRecord(pool, reservationId, fingerprint);
  if (record?.status === "signed" && record.signature_png && record.signed_at) {
    return { kind: "signed", signedAt: record.signed_at.toISOString(), signaturePng: record.signature_png };
  }
  if (record?.status === "declined" && record.decline_reason) {
    return { kind: "declined", reason: record.decline_reason, declinedAt: record.created_at.toISOString() };
  }
  return { kind: "blank" };
}

/** Situação do termo para a recepção acompanhar. */
export async function getSignatureState(reservationId: string): Promise<SignatureState> {
  const exists = await pool.query("SELECT 1 FROM reservations WHERE id = $1", [reservationId]);
  if (exists.rowCount === 0) throw new HttpError(404, "Reserva não encontrada.");
  const { fingerprint, count } = await consumptionsFingerprint(pool, reservationId);
  if (count === 0) return { state: "not_required" };
  const latest = (await pool.query<SignatureRow>(
    `SELECT id, reservation_id, status, expires_at, consumptions_fingerprint, signed_at, created_at, decline_reason
     FROM stay_statement_signatures
     WHERE reservation_id = $1 AND status <> 'revoked'
     ORDER BY created_at DESC LIMIT 1`,
    [reservationId]
  )).rows[0];
  if (!latest) return { state: "none" };
  if (latest.consumptions_fingerprint !== fingerprint) return { state: "stale" };
  if (latest.status === "signed" && latest.signed_at) return { state: "signed", signedAt: latest.signed_at.toISOString() };
  if (latest.status === "declined") return { state: "declined", reason: latest.decline_reason ?? "", declinedAt: latest.created_at.toISOString() };
  if (latest.status === "pending" && latest.expires_at && latest.expires_at > new Date()) {
    return { state: "pending", expiresAt: latest.expires_at.toISOString() };
  }
  return { state: "none" };
}

/**
 * Pedido de assinatura: hóspede em casa e com consumo. Revoga o pedido pendente anterior
 * e devolve o link; o token só existe nesta resposta (o banco guarda o hash).
 */
export async function requestSignature(actorId: string | null, reservationId: string) {
  return inTransaction(async (client) => {
    const reservation = await client.query<{ status: string }>("SELECT status FROM reservations WHERE id = $1 FOR UPDATE", [reservationId]);
    if (!reservation.rows[0]) throw new HttpError(404, "Reserva não encontrada.");
    if (reservation.rows[0].status !== "EmAndamento") {
      throw new HttpError(409, "A assinatura do termo só pode ser pedida com o hóspede em casa.");
    }
    const consumptions = await consumptionsFingerprint(client, reservationId);
    if (consumptions.count === 0) throw new HttpError(409, "Sem consumo lançado, não há termo para assinar.");

    await client.query(
      "UPDATE stay_statement_signatures SET status = 'revoked', revoked_at = now() WHERE reservation_id = $1 AND status = 'pending'",
      [reservationId]
    );
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SIGNATURE_LINK_HOURS * 3_600_000);
    const id = randomUUID();
    await client.query(
      `INSERT INTO stay_statement_signatures
         (id, reservation_id, token_hash, status, expires_at, consumptions_fingerprint, consumptions_total, requested_by)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7)`,
      [id, reservationId, hashToken(token), expiresAt, consumptions.fingerprint, consumptions.total, actorId]
    );
    await appendEvent(client, {
      reservationId, actorId, action: "statement_signature_requested",
      nextState: { signatureId: id, consumptionsTotal: consumptions.total, expiresAt: expiresAt.toISOString() }
    });
    return { signatureId: id, url: `${publicAppUrl()}/assinar/${token}`, expiresAt: expiresAt.toISOString() };
  });
}

/** Revoga os pedidos pendentes (check-out concluído). */
export async function revokePendingSignatures(db: Db, reservationId: string) {
  await db.query(
    "UPDATE stay_statement_signatures SET status = 'revoked', revoked_at = now() WHERE reservation_id = $1 AND status = 'pending'",
    [reservationId]
  );
}

/** "Hóspede não assinou": vale para os consumos de agora e aparece no PDF. */
export async function declineSignature(db: Db, actorId: string | null, reservationId: string, reason: string) {
  const consumptions = await consumptionsFingerprint(db, reservationId);
  await revokePendingSignatures(db, reservationId);
  await db.query(
    `INSERT INTO stay_statement_signatures
       (id, reservation_id, status, consumptions_fingerprint, consumptions_total, decline_reason, requested_by)
     VALUES ($1, $2, 'declined', $3, $4, $5, $6)`,
    [randomUUID(), reservationId, consumptions.fingerprint, consumptions.total, reason, actorId]
  );
  await appendEvent(db, {
    reservationId, actorId, action: "consumptions_signature_declined",
    nextState: { consumptionsTotal: consumptions.total }, reason
  });
}

/** Trava o pedido do token e confere se ainda vale. Todos os motivos dão a mesma resposta. */
async function lockValidRequest(client: PoolClient, token: string) {
  const row = (await client.query<SignatureRow & { reservation_status: string }>(
    `SELECT s.id, s.reservation_id, s.status, s.expires_at, s.consumptions_fingerprint, s.signed_at, s.created_at,
            s.decline_reason, r.status AS reservation_status
     FROM stay_statement_signatures s
     JOIN reservations r ON r.id = s.reservation_id
     WHERE s.token_hash = $1
     FOR UPDATE OF s`,
    [hashToken(token)]
  )).rows[0];
  if (!row) throw new HttpError(404, LINK_INVALID_MESSAGE, { code: "link_invalid" });
  const { fingerprint } = await consumptionsFingerprint(client, row.reservation_id);
  const valid = row.status === "pending"
    && row.expires_at !== null && row.expires_at > new Date()
    && row.reservation_status === "EmAndamento"
    && row.consumptions_fingerprint === fingerprint;
  if (!valid) throw new HttpError(410, LINK_INVALID_MESSAGE, { code: "link_invalid" });
  return row;
}

/** O que a página do hóspede mostra: nada de telefone, e-mail ou acompanhantes. */
async function publicStatement(reservationId: string, expiresAt: Date | null) {
  const data = await loadStatementData(reservationId, { kind: "blank" });
  return {
    holder: { name: data.holder.name, cpf: data.holder.cpf },
    room: data.room,
    checkInDate: data.checkInDate,
    checkOutDate: data.checkOutDate,
    nights: data.nights,
    consumptions: data.consumptions.map(({ createdAt, itemName, quantity, unitPrice, amount }) => ({ createdAt, itemName, quantity, unitPrice, amount })),
    consumptionsTotal: data.consumptionsTotal,
    dailyTotal: data.dailyTotal,
    paidTotal: data.paidTotal,
    balanceDue: data.balanceDue,
    termText: termText(data),
    expiresAt: expiresAt?.toISOString() ?? null
  };
}

export async function viewByToken(token: string) {
  return inTransaction(async (client) => {
    const row = await lockValidRequest(client, token);
    return publicStatement(row.reservation_id, row.expires_at);
  });
}

/** PNG em base64 (com ou sem o prefixo data:), conferido pela assinatura de bytes e pelo tamanho. */
export function decodeSignaturePng(value: string): Buffer {
  const base64 = value.replace(/^data:image\/png;base64,/, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new HttpError(400, "Assinatura inválida.");
  const png = Buffer.from(base64, "base64");
  if (png.length < 100 || png.length > SIGNATURE_MAX_BYTES || !png.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new HttpError(400, "Assinatura inválida.");
  }
  return png;
}

export async function signByToken(token: string, signature: string, signer: { ip: string | null; userAgent: string | null }) {
  const png = decodeSignaturePng(signature);
  return inTransaction(async (client) => {
    const row = await lockValidRequest(client, token);
    const data = await loadStatementData(row.reservation_id, { kind: "blank" });
    const contentHash = statementContentHash(data);
    const signed = await client.query<{ signed_at: Date }>(
      `UPDATE stay_statement_signatures
       SET status = 'signed', signature_png = $2, content_hash = $3, signed_at = now(),
           signer_ip = $4, signer_user_agent = $5, token_hash = NULL
       WHERE id = $1 RETURNING signed_at`,
      [row.id, png, contentHash, signer.ip, signer.userAgent?.slice(0, 300) ?? null]
    );
    await appendEvent(client, {
      reservationId: row.reservation_id, actorId: null, action: "statement_signed",
      nextState: { signatureId: row.id, consumptionsTotal: data.consumptionsTotal, contentHash }
    });
    return {
      signedAt: signed.rows[0].signed_at.toISOString(),
      holderName: data.holder.name,
      holderCpf: data.holder.cpf,
      balanceDue: data.balanceDue
    };
  });
}
