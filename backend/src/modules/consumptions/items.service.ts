import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { diffFields, recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";
import { inactiveDuplicateError } from "../deactivation/deactivation.service.js";
import type { ItemBody } from "./consumptions.schema.js";

interface ItemRow {
  id: string;
  name: string;
  unit_price: string;
  active: boolean;
}

const ITEM_COLUMNS = "id, name, unit_price::text AS unit_price, active";

function toItem(row: ItemRow) {
  return { id: row.id, name: row.name, unitPrice: Math.round(Number(row.unit_price) * 100) / 100, active: row.active };
}

export type ConsumptionItem = ReturnType<typeof toItem>;

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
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

/** Ativos por nome. Os inativos só para quem gerencia, no fim da lista. */
export async function listItems(includeInactive: boolean): Promise<ConsumptionItem[]> {
  const result = await pool.query<ItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM consumption_items WHERE active OR $1 ORDER BY active DESC, LOWER(name)`,
    [includeInactive]
  );
  return result.rows.map(toItem);
}

const DUPLICATE_NAME = "Já existe um item com esse nome.";

async function assertFreeName(client: PoolClient, name: string, ignoreId: string | null) {
  const duplicate = await client.query<{ id: string; active: boolean }>(
    "SELECT id, active FROM consumption_items WHERE LOWER(name) = LOWER($1) AND ($2::uuid IS NULL OR id <> $2) LIMIT 1",
    [name, ignoreId]
  );
  const found = duplicate.rows[0];
  if (found && !found.active) throw inactiveDuplicateError(found.id, "Já existe um item desativado com esse nome. Reative o item.");
  if (found) throw new HttpError(409, DUPLICATE_NAME);
}

function translateUnique(error: unknown): never {
  if (typeof error === "object" && error !== null && (error as { code?: string }).code === "23505") throw new HttpError(409, DUPLICATE_NAME);
  throw error;
}

export async function createItem(actor: AuditActor, body: ItemBody): Promise<ConsumptionItem> {
  try {
    return await inTransaction(async (client) => {
      await assertFreeName(client, body.name, null);
      const created = await client.query<ItemRow>(
        `INSERT INTO consumption_items (id, name, unit_price) VALUES ($1, $2, $3) RETURNING ${ITEM_COLUMNS}`,
        [randomUUID(), body.name, body.unitPrice]
      );
      const item = toItem(created.rows[0]);
      await recordAudit(client, actor, {
        action: "consumption_item_changed",
        target: { type: "consumption_item", id: item.id },
        details: { name: item.name, changes: diffFields(null, { name: item.name, unitPrice: item.unitPrice }) }
      });
      return item;
    });
  } catch (error) {
    return translateUnique(error);
  }
}

/** Nome e preço. O lançamento já feito guarda o preço dele e não muda. */
export async function updateItem(actor: AuditActor, id: string, body: ItemBody): Promise<ConsumptionItem> {
  try {
    return await inTransaction(async (client) => {
      const current = await client.query<ItemRow>(`SELECT ${ITEM_COLUMNS} FROM consumption_items WHERE id = $1 FOR UPDATE`, [id]);
      if (!current.rows[0]) throw new HttpError(404, "Item não encontrado.");
      const before = toItem(current.rows[0]);
      await assertFreeName(client, body.name, id);
      const updated = await client.query<ItemRow>(
        `UPDATE consumption_items SET name = $2, unit_price = $3, updated_at = now() WHERE id = $1 RETURNING ${ITEM_COLUMNS}`,
        [id, body.name, body.unitPrice]
      );
      const item = toItem(updated.rows[0]);
      const changes = diffFields({ name: before.name, unitPrice: before.unitPrice }, { name: item.name, unitPrice: item.unitPrice });
      if (Object.keys(changes).length > 0) {
        await recordAudit(client, actor, { action: "consumption_item_changed", target: { type: "consumption_item", id }, details: { name: item.name, changes } });
      }
      return item;
    });
  } catch (error) {
    return translateUnique(error);
  }
}

/** Desativar tira o item da lista de lançamento; os lançamentos antigos ficam. */
export async function setItemActive(actor: AuditActor, id: string, active: boolean): Promise<ConsumptionItem> {
  return inTransaction(async (client) => {
    const current = await client.query<ItemRow>(`SELECT ${ITEM_COLUMNS} FROM consumption_items WHERE id = $1 FOR UPDATE`, [id]);
    if (!current.rows[0]) throw new HttpError(404, "Item não encontrado.");
    if (current.rows[0].active === active) return toItem(current.rows[0]);
    const updated = await client.query<ItemRow>(
      `UPDATE consumption_items
       SET active = $2, deactivated_at = CASE WHEN $2 THEN NULL ELSE now() END,
           deactivated_by = CASE WHEN $2 THEN NULL ELSE $3::uuid END, updated_at = now()
       WHERE id = $1 RETURNING ${ITEM_COLUMNS}`,
      [id, active, actor.userId]
    );
    return toItem(updated.rows[0]);
  });
}
