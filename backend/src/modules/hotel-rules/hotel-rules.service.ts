import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import { recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";

/** Regras do hotel na ordem em que aparecem na ficha de entrada. */
export async function getHotelRules(db: Pick<PoolClient, "query"> = pool): Promise<string[]> {
  const row = (await db.query<{ value: unknown }>("SELECT value FROM hotel_settings WHERE key = 'check_in_rules'")).rows[0];
  return Array.isArray(row?.value) ? row.value.filter((rule): rule is string => typeof rule === "string") : [];
}

/** Troca a lista inteira e registra antes e depois no Histórico do Administrador. */
export async function updateHotelRules(actor: AuditActor, rules: string[]): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const before = (await client.query<{ value: unknown }>(
      "SELECT value FROM hotel_settings WHERE key = 'check_in_rules' FOR UPDATE"
    )).rows[0]?.value;
    const previous = Array.isArray(before) ? before.filter((rule): rule is string => typeof rule === "string") : [];
    await client.query(
      `INSERT INTO hotel_settings (key, value, updated_at, updated_by) VALUES ('check_in_rules', $1::jsonb, now(), $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(rules), actor.userId]
    );
    if (JSON.stringify(previous) !== JSON.stringify(rules)) {
      await recordAudit(client, actor, { action: "hotel_rules_changed", target: null, details: { before: previous, after: rules } });
    }
    await client.query("COMMIT");
    return rules;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
