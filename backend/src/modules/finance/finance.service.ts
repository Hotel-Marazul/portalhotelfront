import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { findSeason, hotelToday, listSeasons, type Season } from "./seasons.service.js";

/** NUMERIC do Postgres em texto → número com duas casas, sem passar por soma em ponto flutuante. */
export function money(value: string | null | undefined): number {
  return Math.round(Number(value ?? "0") * 100) / 100;
}

async function resolveSeason(seasonId: string | undefined): Promise<Season | null> {
  if (seasonId) return findSeason(pool, seasonId);
  const { seasons, defaultSeasonId } = await listSeasons();
  return seasons.find((season) => season.id === defaultSeasonId) ?? null;
}

/**
 * Reservas da temporada: check-in (no fuso do hotel) dentro de [início, fim).
 * Recebido: tudo o que foi pago nelas, estornos descontados, em qualquer data,
 * inclusive nas canceladas. A receber: saldo das não canceladas (diárias mais consumos), nunca negativo,
 * somado por conta: reservas do mesmo grupo (vários quartos, estadia dividida) se compensam, como no saldo do grupo.
 */
async function reservationTotals(season: Season) {
  const result = await pool.query<{ received: string; receivable: string; reservations: string }>(
    `WITH season_reservations AS (
       SELECT r.id, r.status, r.total_price, COALESCE(r.booking_group_id, r.id) AS account_id
       FROM reservations r
       WHERE (r.check_in_date AT TIME ZONE $3)::date >= $1::date
         AND (r.check_in_date AT TIME ZONE $3)::date < $2::date
     ),
     paid AS (
       SELECT p.reservation_id, SUM(p.amount) AS paid
       FROM reservation_payments p
       JOIN season_reservations sr ON sr.id = p.reservation_id
       GROUP BY p.reservation_id
     ),
     balances AS (
       SELECT sr.account_id, sr.status, COALESCE(paid.paid, 0) AS paid,
              sr.total_price + COALESCE(ct.consumptions_total, 0) - COALESCE(paid.paid, 0) AS balance
       FROM season_reservations sr
       LEFT JOIN paid ON paid.reservation_id = sr.id
       LEFT JOIN reservation_consumption_totals ct ON ct.reservation_id = sr.id
     ),
     accounts AS (
       SELECT GREATEST(0, SUM(balance)) AS receivable
       FROM balances WHERE status <> 'Cancelada'
       GROUP BY account_id
     )
     SELECT COALESCE((SELECT SUM(paid) FROM balances), 0)::text AS received,
            COALESCE((SELECT SUM(receivable) FROM accounts), 0)::text AS receivable,
            (SELECT COUNT(*) FROM balances WHERE status <> 'Cancelada')::text AS reservations`,
    [season.startsOn, season.endsOn, env.HOTEL_TIMEZONE]
  );
  const row = result.rows[0];
  return { received: money(row?.received), receivable: money(row?.receivable), reservations: Number(row?.reservations ?? 0) };
}

const UPCOMING_LIMIT = 8;

/** Só despesas não anuladas. "Hoje" no fuso do hotel separa a pagar de vencidas. */
async function expenseTotals(season: Season) {
  const today = hotelToday();
  const totals = await pool.query<{ paid: string; open: string; overdue: string; open_count: string; overdue_count: string }>(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE paid_on IS NOT NULL), 0)::text AS paid,
            COALESCE(SUM(amount) FILTER (WHERE paid_on IS NULL AND due_date >= $2::date), 0)::text AS open,
            COALESCE(SUM(amount) FILTER (WHERE paid_on IS NULL AND due_date < $2::date), 0)::text AS overdue,
            COUNT(*) FILTER (WHERE paid_on IS NULL AND due_date >= $2::date)::text AS open_count,
            COUNT(*) FILTER (WHERE paid_on IS NULL AND due_date < $2::date)::text AS overdue_count
     FROM expenses WHERE season_id = $1 AND voided_at IS NULL`,
    [season.id, today]
  );
  const byCategory = await pool.query<{ category: string; total: string }>(
    `SELECT category, SUM(amount)::text AS total FROM expenses
     WHERE season_id = $1 AND voided_at IS NULL GROUP BY category ORDER BY SUM(amount) DESC, category`,
    [season.id]
  );
  const upcoming = await pool.query<{ id: string; supplier: string; amount: string; due_date: string }>(
    `SELECT id, supplier, amount::text AS amount, due_date::text AS due_date FROM expenses
     WHERE season_id = $1 AND voided_at IS NULL AND paid_on IS NULL
     ORDER BY due_date, created_at LIMIT ${UPCOMING_LIMIT}`,
    [season.id]
  );
  const row = totals.rows[0];
  return {
    paid: money(row?.paid),
    open: money(row?.open),
    overdue: money(row?.overdue),
    openCount: Number(row?.open_count ?? 0),
    overdueCount: Number(row?.overdue_count ?? 0),
    byCategory: byCategory.rows.map((item) => ({ category: item.category, total: money(item.total) })),
    upcoming: upcoming.rows.map((item) => ({
      id: item.id, supplier: item.supplier, amount: money(item.amount), dueDate: item.due_date, overdue: item.due_date < today
    }))
  };
}

export async function financeSummary(seasonId: string | undefined) {
  const season = await resolveSeason(seasonId);
  if (!season) {
    if (seasonId) throw new HttpError(404, "Temporada não encontrada.");
    return { season: null };
  }
  const [reservations, expenses] = await Promise.all([reservationTotals(season), expenseTotals(season)]);
  // Saldo em centavos: recebido menos despesas pagas.
  const balance = Math.round(reservations.received * 100 - expenses.paid * 100) / 100;
  return { season, ...reservations, expenses, balance };
}
