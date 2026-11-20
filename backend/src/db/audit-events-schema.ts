import { AUDIT_ACTIONS } from "../modules/audit/audit.types.js";
import { pool } from "./client.js";

// Vem de uma constante fixa do código, nunca de entrada externa.
const AUDIT_ACTION_SQL_LIST = AUDIT_ACTIONS.map((action) => `'${action}'`).join(", ");

/**
 * Histórico de acessos e de mudanças sensíveis. Só o Administrador lê.
 * Nunca guarda senha, hash, token ou cookie: `details` tem formato fixo por ação.
 */
export async function migrateAuditEventsSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS audit_events (
        id UUID PRIMARY KEY,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        actor_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT NULL,
        action TEXT NOT NULL,
        target_type TEXT NULL,
        target_id TEXT NULL,
        ip TEXT NULL,
        user_agent TEXT NULL,
        details JSONB NOT NULL DEFAULT '{}'::jsonb
      );
      CREATE INDEX IF NOT EXISTS audit_events_occurred_idx ON audit_events (occurred_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS audit_events_actor_idx ON audit_events (actor_user_id, occurred_at DESC);
      CREATE INDEX IF NOT EXISTS audit_events_target_idx ON audit_events (target_type, target_id, occurred_at DESC);
    `);
    // Recriar o CHECK revalida a tabela inteira: só quando a lista de ações mudou.
    const current = await client.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
       WHERE conname = 'audit_events_action_check' AND conrelid = 'audit_events'::regclass`
    );
    const definition = current.rows[0]?.definition ?? "";
    const listed = definition.match(/'[a-z_]+'/g) ?? [];
    const upToDate = listed.length === AUDIT_ACTIONS.length && AUDIT_ACTIONS.every((action) => listed.includes(`'${action}'`));
    if (!upToDate) {
      await client.query(`
        ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_action_check;
        ALTER TABLE audit_events ADD CONSTRAINT audit_events_action_check CHECK (action IN (${AUDIT_ACTION_SQL_LIST}));
      `);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
