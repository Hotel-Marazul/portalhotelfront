import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { defaultSeason, findSeason, listSeasons, type Season } from "./seasons.service.js";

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
 * inclusive nas canceladas. A receber: saldo das não canceladas, nunca negativo.
 */
async function reservationTotals(season: Season) {
  const result = await pool.query<{ received: string; receivable: string; reservations: string }>(
    `WITH season_reservations AS (
       SELECT r.id, r.status, r.total_price
       FROM reservations r
       WHERE (r.check_in_date AT TIME ZONE $3)::date >= $1::date
         AND (r.check_in_date AT TIME ZONE $3)::date < $2::date
     ),
     paid AS (
       SELECT p.reservation_id, SUM(p.amount) AS paid
       FROM reservation_payments p
       JOIN season_reservations sr ON sr.id = p.reservation_id
       GROUP BY p.reservation_id
     )
     SELECT COALESCE(SUM(paid.paid), 0)::text AS received,
            COALESCE(SUM(GREATEST(0, sr.total_price - COALESCE(paid.paid, 0))) FILTER (WHERE sr.status <> 'Cancelada'), 0)::text AS receivable,
            COUNT(*) FILTER (WHERE sr.status <> 'Cancelada')::text AS reservations
     FROM season_reservations sr
     LEFT JOIN paid ON paid.reservation_id = sr.id`,
    [season.startsOn, season.endsOn, env.HOTEL_TIMEZONE]
  );
  const row = result.rows[0];
  return { received: money(row?.received), receivable: money(row?.receivable), reservations: Number(row?.reservations ?? 0) };
}

export async function financeSummary(seasonId: string | undefined) {
  const season = await resolveSeason(seasonId);
  if (!season) {
    if (seasonId) throw new HttpError(404, "Temporada não encontrada.");
    return { season: null };
  }
  return { season, ...(await reservationTotals(season)) };
}
