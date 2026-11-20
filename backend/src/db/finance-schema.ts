import { pool } from "./client.js";

/**
 * Financeiro do Administrador. Temporada com fim exclusivo, como as tarifas:
 * "01/12 a 01/03" vale para check-ins até 28/02. O banco recusa sobreposição.
 */
export async function migrateFinanceSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE EXTENSION IF NOT EXISTS btree_gist");
    await client.query(`
      CREATE TABLE IF NOT EXISTS seasons (
        id UUID PRIMARY KEY,
        name TEXT NOT NULL,
        starts_on DATE NOT NULL,
        ends_on DATE NOT NULL,
        created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT seasons_period_check CHECK (ends_on > starts_on),
        CONSTRAINT seasons_no_overlap EXCLUDE USING gist (daterange(starts_on, ends_on) WITH &&)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS seasons_name_lower_key ON seasons (LOWER(name));
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
