import { randomUUID } from "node:crypto";
import type { Request } from "express";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import type { AuditActor, AuditEvent } from "./audit.types.js";

const USER_AGENT_LIMIT = 200;
const EMAIL_LIMIT = 254;

type PriceValue = number | string | boolean | null;

/** Só os campos que mudaram, com antes e depois. Números iguais escritos diferente ("300.00" e 300) não contam. */
export function diffFields(
  before: Record<string, PriceValue> | null,
  after: Record<string, PriceValue>
): Record<string, { before: PriceValue; after: PriceValue }> {
  const normalize = (value: PriceValue | undefined): PriceValue =>
    value === undefined || value === "" ? null : typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
  const changes: Record<string, { before: PriceValue; after: PriceValue }> = {};
  for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
    const previous = normalize(before?.[key]);
    const next = normalize(after[key]);
    if (previous !== next) changes[key] = { before: previous, after: next };
  }
  return changes;
}

/** Quem está fazendo a requisição, já autenticado. */
export function auditActor(req: Request): AuditActor {
  return {
    userId: req.user?.id ?? null,
    email: req.user?.email ?? null,
    ip: req.ip ?? null,
    userAgent: req.get("user-agent")?.slice(0, USER_AGENT_LIMIT) ?? null
  };
}

type Executor = Pick<PoolClient, "query">;

async function insert(executor: Executor, actor: AuditActor, event: AuditEvent): Promise<void> {
  const details = "details" in event ? event.details : {};
  await executor.query(
    `INSERT INTO audit_events (id, actor_user_id, actor_email, action, target_type, target_id, ip, user_agent, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      randomUUID(),
      actor.userId,
      actor.email?.slice(0, EMAIL_LIMIT) ?? null,
      event.action,
      event.target?.type ?? null,
      event.target?.id ?? null,
      actor.ip,
      actor.userAgent?.slice(0, USER_AGENT_LIMIT) ?? null,
      JSON.stringify(details)
    ]
  );
}

/**
 * Grava o registro pelo mesmo `client` da transação da mudança:
 * se o registro falhar, a mudança é desfeita junto.
 */
export function recordAudit(client: PoolClient, actor: AuditActor, event: AuditEvent): Promise<void> {
  return insert(client, actor, event);
}

/**
 * Login: melhor esforço. Uma falha da tabela vai para o log e não tranca ninguém para fora.
 * No login certo, atualiza também o último acesso do usuário.
 */
export async function recordLoginAttempt(
  actor: AuditActor,
  event: Extract<AuditEvent, { action: "login_succeeded" | "login_failed" }>
): Promise<void> {
  try {
    if (event.action === "login_succeeded") {
      await pool.query("UPDATE users SET last_login_at = now() WHERE id = $1", [event.target.id]);
    }
    await insert(pool, actor, event);
  } catch (error) {
    console.error(JSON.stringify({
      event: "audit_login_write_failed",
      action: event.action,
      code: typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined
    }));
  }
}
