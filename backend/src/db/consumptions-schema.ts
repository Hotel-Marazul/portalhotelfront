import { randomUUID } from "node:crypto";
import { pool } from "./client.js";

/** Itens que já vêm cadastrados, só quando a tabela está vazia. */
export const INITIAL_CONSUMPTION_ITEMS = [
  { name: "Água mineral 500 ml", unitPrice: 5 },
  { name: "Coca-Cola lata 350 ml", unitPrice: 7 },
  { name: "Coca-Cola 600 ml", unitPrice: 10 }
] as const;

export async function migrateConsumptionsSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS consumption_items (
        id UUID PRIMARY KEY,
        name TEXT NOT NULL,
        unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price > 0),
        active BOOLEAN NOT NULL DEFAULT TRUE,
        deactivated_at TIMESTAMPTZ NULL,
        deactivated_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS consumption_items_name_lower_key ON consumption_items (LOWER(name));

      CREATE TABLE IF NOT EXISTS reservation_consumptions (
        id UUID PRIMARY KEY,
        reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
        item_id UUID NOT NULL REFERENCES consumption_items(id) ON DELETE RESTRICT,
        item_name TEXT NOT NULL,
        unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price > 0),
        quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
        amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
        idempotency_key UUID NOT NULL,
        created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        cancelled_at TIMESTAMPTZ NULL,
        cancelled_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        cancel_reason TEXT NULL,
        CONSTRAINT reservation_consumptions_cancel_reason_check CHECK (cancelled_at IS NULL OR cancel_reason IS NOT NULL),
        CONSTRAINT reservation_consumptions_idempotency_key UNIQUE (reservation_id, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS reservation_consumptions_reservation_idx ON reservation_consumptions (reservation_id, created_at);

      -- A conta da reserva é total_price mais isto. Só lançamentos não cancelados.
      CREATE OR REPLACE VIEW reservation_consumption_totals AS
        SELECT reservation_id, SUM(amount) AS consumptions_total
        FROM reservation_consumptions
        WHERE cancelled_at IS NULL
        GROUP BY reservation_id;
    `);
    // Semeia só com a tabela vazia: item renomeado ou desativado pelo Gerente não volta.
    await client.query("LOCK TABLE consumption_items IN SHARE ROW EXCLUSIVE MODE");
    const existing = await client.query("SELECT 1 FROM consumption_items LIMIT 1");
    if (existing.rowCount === 0) {
      for (const item of INITIAL_CONSUMPTION_ITEMS) {
        await client.query("INSERT INTO consumption_items (id, name, unit_price) VALUES ($1, $2, $3)", [randomUUID(), item.name, item.unitPrice]);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
