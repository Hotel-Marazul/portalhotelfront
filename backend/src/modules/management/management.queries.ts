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
}

/** Saldo (total menos pagamentos líquidos de estornos) das reservas com saldo positivo. */
export async function balances(reservationIds: string[] | null): Promise<BalanceRow[]> {
  const rows = await query<{ id: string; balance: string; check_out: string; overdue: boolean }>(
    `SELECT r.id,
            (r.total_price - COALESCE(SUM(p.amount), 0))::text AS balance,
            to_char(r.check_out_date AT TIME ZONE $1, 'YYYY-MM-DD') AS check_out,
            r.check_out_date < CURRENT_TIMESTAMP AS overdue
     FROM reservations r
     LEFT JOIN reservation_payments p ON p.reservation_id = r.id
     WHERE r.status = ANY($2::text[])
       AND ($3::uuid[] IS NULL OR r.id = ANY($3::uuid[]))
     GROUP BY r.id
     HAVING r.total_price - COALESCE(SUM(p.amount), 0) > 0
     ORDER BY r.check_out_date`,
    [HOTEL_TIMEZONE, BLOCKING_RESERVATION_STATUSES, reservationIds]
  );
  return rows.map((row) => ({ id: row.id, balance: Number(row.balance), checkOut: row.check_out, overdue: row.overdue }));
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
