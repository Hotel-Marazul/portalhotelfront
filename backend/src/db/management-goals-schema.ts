import { pool } from "./client.js";

/** Meta de receita do mês da Gestão; `month` é sempre o dia 1. */
export async function migrateManagementGoalsSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS management_revenue_goals (
        month DATE PRIMARY KEY CHECK (EXTRACT(DAY FROM month) = 1),
        amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
        updated_by UUID NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
