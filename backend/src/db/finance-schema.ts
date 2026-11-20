import { EXPENSE_CATEGORIES } from "../modules/finance/expenses.schema.js";
import { pool } from "./client.js";

// Vem de uma constante fixa do código, nunca de entrada externa.
const EXPENSE_CATEGORY_SQL_LIST = EXPENSE_CATEGORIES.map((category) => `'${category}'`).join(", ");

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

      CREATE TABLE IF NOT EXISTS expenses (
        id UUID PRIMARY KEY,
        season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
        supplier TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN (${EXPENSE_CATEGORY_SQL_LIST})),
        description TEXT NOT NULL DEFAULT '',
        invoice_date DATE NULL,
        amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
        due_date DATE NOT NULL,
        paid_on DATE NULL,
        voided_at TIMESTAMPTZ NULL,
        voided_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        void_reason TEXT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT expenses_void_reason_check CHECK (voided_at IS NULL OR void_reason IS NOT NULL)
      );
      CREATE INDEX IF NOT EXISTS expenses_season_due_idx ON expenses (season_id, due_date);
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
