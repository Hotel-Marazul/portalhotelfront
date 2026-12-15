import { query } from "../../db/client.js";
import { HOTEL_TIMEZONE } from "../../utils/reservation.js";
import { BLOCKING_RESERVATION_STATUSES } from "../../utils/reservation-status.js";

const ROOM_STATUS_MAINTENANCE = "Manutenção";

export interface StayRow {
  id: string;
  categoryId: string;
  checkIn: string;
  checkOut: string;
  totalPrice: number;
  discounted: boolean;
}

export interface CategoryRooms {
  id: string;
  name: string;
  rooms: number;
}

/** Quartos operacionais (ativos e fora de manutenção) por categoria, como no counter-summary. */
export async function operationalRoomsByCategory(): Promise<CategoryRooms[]> {
  const rows = await query<{ id: string; name: string; rooms: number }>(
    `SELECT c.id, c.name, COUNT(r.id)::int AS rooms
     FROM categories c
     INNER JOIN rooms r ON r.category_id = c.id AND r.active AND r.status <> $1
     GROUP BY c.id, c.name
     ORDER BY c.name`,
    [ROOM_STATUS_MAINTENANCE]
  );
  return rows;
}

/** Reservas não canceladas com alguma noite civil em [from, toExclusive). */
export async function staysBetween(from: string, toExclusive: string): Promise<StayRow[]> {
  const rows = await query<{
    id: string;
    category_id: string;
    check_in: string;
    check_out: string;
    total_price: string;
    discounted: boolean;
  }>(
    `SELECT r.id, rm.category_id,
            to_char(r.check_in_date AT TIME ZONE $1, 'YYYY-MM-DD') AS check_in,
            to_char(r.check_out_date AT TIME ZONE $1, 'YYYY-MM-DD') AS check_out,
            r.total_price::text AS total_price,
            (r.discount_amount > 0 OR r.price_source = 'manual') AS discounted
     FROM reservations r
     INNER JOIN rooms rm ON rm.id = r.room_id
     WHERE r.status = ANY($2::text[])
       AND (r.check_in_date AT TIME ZONE $1)::date < $4::date
       AND GREATEST((r.check_out_date AT TIME ZONE $1)::date, (r.check_in_date AT TIME ZONE $1)::date + 1) > $3::date`,
    [HOTEL_TIMEZONE, BLOCKING_RESERVATION_STATUSES, from, toExclusive]
  );
  return rows.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    checkIn: row.check_in,
    checkOut: row.check_out,
    totalPrice: Number(row.total_price),
    discounted: row.discounted
  }));
}

export interface BalanceRow {
  id: string;
  balance: number;
  checkOut: string;
  overdue: boolean;
  clientName: string;
  roomNumber: number;
}

/** Saldo (diárias mais consumos, menos pagamentos líquidos de estornos) das reservas com saldo positivo. */
export async function balances(reservationIds: string[] | null): Promise<BalanceRow[]> {
  const rows = await query<{ id: string; group_id: string | null; balance: string; check_out: string; overdue: boolean; client_name: string; room_number: number }>(
    `WITH listed AS (
       SELECT r.id, r.booking_group_id
       FROM reservations r
       WHERE r.status = ANY($2::text[])
         AND ($3::uuid[] IS NULL OR r.id = ANY($3::uuid[]))
     )
     SELECT r.id, r.booking_group_id::text AS group_id,
            (r.total_price + COALESCE(MAX(ct.consumptions_total), 0) - COALESCE(SUM(p.amount), 0))::text AS balance,
            to_char(r.check_out_date AT TIME ZONE $1, 'YYYY-MM-DD') AS check_out,
            r.check_out_date < CURRENT_TIMESTAMP AS overdue,
            c.full_name AS client_name,
            rm.number AS room_number
     FROM reservations r
     INNER JOIN clients c ON c.id = r.client_id
     INNER JOIN rooms rm ON rm.id = r.room_id
     LEFT JOIN reservation_payments p ON p.reservation_id = r.id
     -- Uma linha por reserva na view: não multiplica os pagamentos.
     LEFT JOIN reservation_consumption_totals ct ON ct.reservation_id = r.id
     WHERE r.status = ANY($2::text[])
       -- As listadas e, para compensar o grupo, as outras reservas dos grupos delas.
       AND (r.id IN (SELECT id FROM listed)
         OR r.booking_group_id IN (SELECT booking_group_id FROM listed WHERE booking_group_id IS NOT NULL))
     GROUP BY r.id, c.full_name, rm.number
     ORDER BY r.check_out_date, r.id`,
    [HOTEL_TIMEZONE, BLOCKING_RESERVATION_STATUSES, reservationIds]
  );
  // Pago a mais numa reserva do grupo (ex.: sinal na original de uma estadia dividida) abate
  // o saldo das outras do mesmo grupo, a começar pela que sai primeiro.
  const credit = new Map<string, number>();
  for (const row of rows) {
    const balance = Number(row.balance);
    if (row.group_id && balance < 0) credit.set(row.group_id, (credit.get(row.group_id) ?? 0) - balance);
  }
  const wanted = reservationIds ? new Set(reservationIds) : null;
  const result: BalanceRow[] = [];
  for (const row of rows) {
    let balance = Number(row.balance);
    if (balance <= 0) continue;
    const available = row.group_id ? credit.get(row.group_id) ?? 0 : 0;
    if (available > 0) {
      const used = Math.min(available, balance);
      credit.set(row.group_id!, available - used);
      balance = Math.round((balance - used) * 100) / 100;
    }
    if (balance <= 0 || (wanted && !wanted.has(row.id))) continue;
    result.push({ id: row.id, balance, checkOut: row.check_out, overdue: row.overdue, clientName: row.client_name, roomNumber: row.room_number });
  }
  return result;
}

/** Mês (YYYY-MM) da primeira reserva não cancelada, ou null sem reservas. */
export async function firstReservationMonth(): Promise<string | null> {
  const rows = await query<{ month: string | null }>(
    `SELECT to_char(MIN(check_in_date AT TIME ZONE $1), 'YYYY-MM') AS month
     FROM reservations WHERE status = ANY($2::text[])`,
    [HOTEL_TIMEZONE, BLOCKING_RESERVATION_STATUSES]
  );
  return rows[0]?.month ?? null;
}

export async function revenueGoal(month: string): Promise<number | null> {
  const rows = await query<{ amount: string }>(
    `SELECT amount::text AS amount FROM management_revenue_goals WHERE month = $1::date`,
    [`${month}-01`]
  );
  return rows[0] ? Number(rows[0].amount) : null;
}

/** Metas dos meses pedidos (YYYY-MM), só os que têm meta. */
export async function revenueGoals(months: string[]): Promise<Map<string, number>> {
  const rows = await query<{ month: string; amount: string }>(
    `SELECT to_char(month, 'YYYY-MM') AS month, amount::text AS amount
     FROM management_revenue_goals WHERE month = ANY($1::date[])`,
    [months.map((month) => `${month}-01`)]
  );
  return new Map(rows.map((row) => [row.month, Number(row.amount)]));
}

/** Grava a meta do mês, ou remove com `null`. */
export async function saveRevenueGoal(month: string, amount: number | null, userId: string | null): Promise<void> {
  if (amount === null) {
    await query(`DELETE FROM management_revenue_goals WHERE month = $1::date`, [`${month}-01`]);
    return;
  }
  await query(
    `INSERT INTO management_revenue_goals (month, amount, updated_by, updated_at)
     VALUES ($1::date, $2, $3, NOW())
     ON CONFLICT (month) DO UPDATE SET amount = EXCLUDED.amount, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [`${month}-01`, amount, userId]
  );
}

export interface UpcomingSeason {
  from: string;
  until: string | null;
  categoryIds: string[];
  catalogName: string | null;
}

/** Próximo início de tarifa sazonal de categoria ativa em (after, upTo]. */
export async function upcomingSeason(after: string, upTo: string): Promise<UpcomingSeason | null> {
  const rows = await query<{ valid_from: string; valid_until: string | null; category_ids: string[]; catalog_code: string | null }>(
    `SELECT to_char(rate_valid_from, 'YYYY-MM-DD') AS valid_from,
            to_char(MAX(rate_valid_until), 'YYYY-MM-DD') AS valid_until,
            array_agg(id) AS category_ids,
            MAX(tariff_catalog_code) AS catalog_code
     FROM categories
     WHERE active AND rate_valid_from > $1::date AND rate_valid_from <= $2::date
     GROUP BY rate_valid_from
     ORDER BY rate_valid_from
     LIMIT 1`,
    [after, upTo]
  );
  const row = rows[0];
  if (!row) return null;
  let catalogName: string | null = null;
  if (row.catalog_code) {
    const catalog = await query<{ exists: boolean }>(`SELECT to_regclass('hotel_seasonal_rate_catalogs') IS NOT NULL AS exists`);
    if (catalog[0]?.exists) {
      const named = await query<{ name: string }>(`SELECT name FROM hotel_seasonal_rate_catalogs WHERE code = $1`, [row.catalog_code]);
      catalogName = named[0]?.name ?? null;
    }
  }
  return { from: row.valid_from, until: row.valid_until, categoryIds: row.category_ids, catalogName };
}
