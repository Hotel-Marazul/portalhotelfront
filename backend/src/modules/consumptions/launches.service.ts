import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";

/** Consumo só depois do check-in: hospedada ou já concluída (frigobar conferido na saída). */
export const CONSUMPTION_STATUSES = ["EmAndamento", "Concluída", "Concluida"];

interface LaunchRow {
  id: string;
  item_id: string;
  item_name: string;
  unit_price: string;
  quantity: number;
  amount: string;
  created_at: Date;
  created_by_name: string | null;
  cancelled_at: Date | null;
  cancelled_by_name: string | null;
  cancel_reason: string | null;
}

const toMoney = (value: string) => Math.round(Number(value) * 100) / 100;

function toLaunch(row: LaunchRow) {
  return {
    id: row.id,
    itemId: row.item_id,
    itemName: row.item_name,
    unitPrice: toMoney(row.unit_price),
    quantity: row.quantity,
    amount: toMoney(row.amount),
    createdAt: row.created_at.toISOString(),
    createdBy: row.created_by_name,
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    cancelledBy: row.cancelled_by_name,
    cancelReason: row.cancel_reason
  };
}

export type ConsumptionLaunch = ReturnType<typeof toLaunch>;

const LAUNCH_SELECT = `
  SELECT c.id, c.item_id, c.item_name, c.unit_price::text AS unit_price, c.quantity, c.amount::text AS amount,
         c.created_at, creator.name AS created_by_name, c.cancelled_at, canceller.name AS cancelled_by_name, c.cancel_reason
  FROM reservation_consumptions c
  LEFT JOIN users creator ON creator.id = c.created_by
  LEFT JOIN users canceller ON canceller.id = c.cancelled_by`;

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

async function appendEvent(client: PoolClient, reservationId: string, actorId: string | null, action: string, nextState: unknown, reason?: string) {
  await client.query(
    `INSERT INTO reservation_events (id, reservation_id, actor_type, actor_id, action, next_state, reason)
     VALUES ($1, $2, 'user', $3, $4, $5::jsonb, $6)`,
    [randomUUID(), reservationId, actorId, action, JSON.stringify(nextState), reason ?? null]
  );
}

export async function listLaunches(reservationId: string): Promise<{ items: ConsumptionLaunch[]; total: number }> {
  const exists = await pool.query("SELECT 1 FROM reservations WHERE id = $1", [reservationId]);
  if (exists.rowCount === 0) throw new HttpError(404, "Reserva não encontrada.");
  const result = await pool.query<LaunchRow>(`${LAUNCH_SELECT} WHERE c.reservation_id = $1 ORDER BY c.created_at, c.id`, [reservationId]);
  const items = result.rows.map(toLaunch);
  const totalCents = items.filter((item) => !item.cancelledAt).reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  return { items, total: totalCents / 100 };
}

/**
 * Trava a reserva, confere o andamento e o item, e grava com o nome e o preço do momento.
 * A mesma chave de idempotência devolve o lançamento que já existe.
 */
export async function launchConsumption(
  actorId: string | null,
  reservationId: string,
  input: { itemId: string; quantity: number; idempotencyKey: string }
): Promise<{ launch: ConsumptionLaunch; created: boolean }> {
  return inTransaction(async (client) => {
    const reservation = await client.query<{ status: string }>("SELECT status FROM reservations WHERE id = $1 FOR UPDATE", [reservationId]);
    if (!reservation.rows[0]) throw new HttpError(404, "Reserva não encontrada.");

    const previous = await client.query<LaunchRow & { quantity: number; item_id: string }>(
      `${LAUNCH_SELECT} WHERE c.reservation_id = $1 AND c.idempotency_key = $2`,
      [reservationId, input.idempotencyKey]
    );
    if (previous.rows[0]) {
      if (previous.rows[0].item_id !== input.itemId || previous.rows[0].quantity !== input.quantity) {
        throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
      }
      return { launch: toLaunch(previous.rows[0]), created: false };
    }

    if (!CONSUMPTION_STATUSES.includes(reservation.rows[0].status)) {
      throw new HttpError(409, "Consumo só pode ser lançado com o hóspede em casa ou depois do check-out.");
    }
    const item = await client.query<{ name: string; unit_price: string; active: boolean }>(
      "SELECT name, unit_price::text AS unit_price, active FROM consumption_items WHERE id = $1",
      [input.itemId]
    );
    if (!item.rows[0] || !item.rows[0].active) throw new HttpError(400, "Escolha um item de consumo ativo.");

    const unitCents = Math.round(Number(item.rows[0].unit_price) * 100);
    const amount = (unitCents * input.quantity) / 100;
    const id = randomUUID();
    await client.query(
      `INSERT INTO reservation_consumptions (id, reservation_id, item_id, item_name, unit_price, quantity, amount, idempotency_key, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, reservationId, input.itemId, item.rows[0].name, item.rows[0].unit_price, input.quantity, amount, input.idempotencyKey, actorId]
    );
    await appendEvent(client, reservationId, actorId, "consumption_added", {
      consumptionId: id, item: item.rows[0].name, quantity: input.quantity, unitPrice: unitCents / 100, amount
    });
    const saved = await client.query<LaunchRow>(`${LAUNCH_SELECT} WHERE c.id = $1`, [id]);
    return { launch: toLaunch(saved.rows[0]), created: true };
  });
}

/** Cancelar tira do saldo e guarda quem, quando e por quê. Não volta atrás. */
export async function cancelConsumption(actorId: string | null, reservationId: string, consumptionId: string, reason: string): Promise<ConsumptionLaunch> {
  return inTransaction(async (client) => {
    await client.query("SELECT 1 FROM reservations WHERE id = $1 FOR UPDATE", [reservationId]);
    const current = await client.query<{ cancelled_at: Date | null; item_name: string; quantity: number; amount: string }>(
      "SELECT cancelled_at, item_name, quantity, amount::text AS amount FROM reservation_consumptions WHERE id = $1 AND reservation_id = $2 FOR UPDATE",
      [consumptionId, reservationId]
    );
    if (!current.rows[0]) throw new HttpError(404, "Lançamento não encontrado.");
    if (current.rows[0].cancelled_at) throw new HttpError(409, "Esse lançamento já foi cancelado.");
    await client.query(
      "UPDATE reservation_consumptions SET cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 WHERE id = $1",
      [consumptionId, actorId, reason]
    );
    await appendEvent(client, reservationId, actorId, "consumption_cancelled", {
      consumptionId, item: current.rows[0].item_name, quantity: current.rows[0].quantity, amount: toMoney(current.rows[0].amount)
    }, reason);
    const saved = await client.query<LaunchRow>(`${LAUNCH_SELECT} WHERE c.id = $1`, [consumptionId]);
    return toLaunch(saved.rows[0]);
  });
}
