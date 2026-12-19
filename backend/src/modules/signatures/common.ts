import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";

/** Peças comuns às assinaturas pelo celular do hóspede (termo de consumos e ficha de entrada). */

export const SIGNATURE_LINK_HOURS = 24;
export const SIGNATURE_MAX_BYTES = 60 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const LINK_INVALID_MESSAGE = "Este link não vale mais. Peça um novo link na recepção.";

export type Db = Pick<PoolClient, "query">;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function publicAppUrl(): string {
  const configured = env.APP_PUBLIC_URL ?? env.CORS_ORIGINS.split(",")[0]?.trim() ?? "http://localhost:3000";
  return configured.replace(/\/+$/, "");
}

/** Token (de 43 caracteres) que vai no link; o banco guarda só o hash. */
export function tokenFromUrl(url: string): string | null {
  const match = /\/([A-Za-z0-9_-]{43})\/?$/.exec(url.trim());
  return match ? match[1] : null;
}

export async function appendEvent(
  db: Db,
  input: { reservationId: string; actorId: string | null; action: string; nextState?: unknown; reason?: string }
) {
  await db.query(
    `INSERT INTO reservation_events (id, reservation_id, actor_type, actor_id, action, next_state, reason)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [randomUUID(), input.reservationId, input.actorId ? "user" : "system", input.actorId, input.action,
      JSON.stringify(input.nextState ?? null), input.reason ?? null]
  );
}

export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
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
