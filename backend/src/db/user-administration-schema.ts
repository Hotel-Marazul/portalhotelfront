import { pool } from "./client.js";

/**
 * Situação de cada usuário, conferida pelo authMiddleware a cada requisição.
 * `session_version` vai no token (claim `ver`); aumentar o número derruba as sessões abertas.
 */
export async function migrateUserAdministrationSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ NULL;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_by UUID NULL
        REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL;
    `);
    // E-mail único sem diferenciar caixa. Se um banco antigo já tiver duplicados por caixa,
    // o índice não é criado e a checagem do cadastro segue valendo sozinha.
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM users GROUP BY LOWER(email) HAVING COUNT(*) > 1) THEN
          CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (LOWER(email));
        END IF;
      END $$;
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
