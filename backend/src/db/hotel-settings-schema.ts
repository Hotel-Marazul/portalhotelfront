import { pool } from "./client.js";

/** Regras do hotel que entram na ficha de entrada; o gerente edita em Tarifas (add-check-in-form). */
export const INITIAL_CHECK_IN_RULES = [
  "Check-in a partir das 14h e check-out até as 12h.",
  "Entrada pela manhã quando o quarto já estiver liberado.",
  "Não aceitamos animais de estimação."
];

export async function migrateHotelSettingsSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS hotel_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by UUID NULL REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    // Só na primeira vez: depois as regras são do gerente.
    await client.query(
      "INSERT INTO hotel_settings (key, value) VALUES ('check_in_rules', $1::jsonb) ON CONFLICT (key) DO NOTHING",
      [JSON.stringify(INITIAL_CHECK_IN_RULES)]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
