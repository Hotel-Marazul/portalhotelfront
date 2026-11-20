import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { diffFields, recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";
import type { SeasonBody } from "./finance.schema.js";

interface SeasonRow {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
}

const SEASON_COLUMNS = "id, name, starts_on::text AS starts_on, ends_on::text AS ends_on";

export function toSeason(row: SeasonRow) {
  return { id: row.id, name: row.name, startsOn: row.starts_on, endsOn: row.ends_on };
}

export type Season = ReturnType<typeof toSeason>;

export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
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

/** Hoje no fuso do hotel, como AAAA-MM-DD. */
export function hotelToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.HOTEL_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * A temporada que contém hoje; senão a mais recente que já começou; senão a próxima.
 * Recebe a lista ordenada por início, do mais recente para o mais antigo.
 */
export function defaultSeason<T extends { startsOn: string; endsOn: string }>(seasons: T[], today: string): T | null {
  return seasons.find((season) => season.startsOn <= today && today < season.endsOn)
    ?? seasons.find((season) => season.startsOn <= today)
    ?? [...seasons].reverse().find((season) => season.startsOn > today)
    ?? null;
}

export async function listSeasons(): Promise<{ seasons: Season[]; defaultSeasonId: string | null }> {
  const result = await pool.query<SeasonRow>(`SELECT ${SEASON_COLUMNS} FROM seasons ORDER BY starts_on DESC`);
  const seasons = result.rows.map(toSeason);
  return { seasons, defaultSeasonId: defaultSeason(seasons, hotelToday())?.id ?? null };
}

export async function findSeason(client: Pick<PoolClient, "query">, id: string): Promise<Season> {
  const result = await client.query<SeasonRow>(`SELECT ${SEASON_COLUMNS} FROM seasons WHERE id = $1`, [id]);
  if (!result.rows[0]) throw new HttpError(404, "Temporada não encontrada.");
  return toSeason(result.rows[0]);
}

const DUPLICATE_NAME = "Já existe uma temporada com esse nome.";

/** Conflito de período e de nome, com mensagem que diz qual temporada atrapalha. */
async function assertFree(client: PoolClient, body: SeasonBody, ignoreId: string | null) {
  // Serializa cadastros e edições: a checagem e a gravação não correm com outra igual.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('seasons_write'))");
  const overlap = await client.query<{ name: string }>(
    `SELECT name FROM seasons
     WHERE daterange(starts_on, ends_on) && daterange($1::date, $2::date) AND ($3::uuid IS NULL OR id <> $3)
     ORDER BY starts_on LIMIT 1`,
    [body.startsOn, body.endsOn, ignoreId]
  );
  if (overlap.rows[0]) throw new HttpError(409, `Já existe a temporada "${overlap.rows[0].name}" nesse período.`);
  const duplicate = await client.query("SELECT 1 FROM seasons WHERE LOWER(name) = LOWER($1) AND ($2::uuid IS NULL OR id <> $2)", [body.name, ignoreId]);
  if (duplicate.rowCount) throw new HttpError(409, DUPLICATE_NAME);
}

/** O que sobrar de uma corrida chega aqui; o errorHandler falaria em quarto no 23P01. */
function translateConstraint(error: unknown): never {
  const code = typeof error === "object" && error !== null ? (error as { code?: string }).code : undefined;
  if (code === "23P01") throw new HttpError(409, "Já existe uma temporada nesse período.");
  if (code === "23505") throw new HttpError(409, DUPLICATE_NAME);
  throw error;
}

export async function createSeason(actor: AuditActor, body: SeasonBody): Promise<Season> {
  try {
    return await inTransaction(async (client) => {
      await assertFree(client, body, null);
      const created = await client.query<SeasonRow>(
        `INSERT INTO seasons (id, name, starts_on, ends_on, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING ${SEASON_COLUMNS}`,
        [randomUUID(), body.name, body.startsOn, body.endsOn, actor.userId]
      );
      const season = toSeason(created.rows[0]);
      await recordAudit(client, actor, {
        action: "season_created",
        target: { type: "season", id: season.id },
        details: { name: season.name, startsOn: season.startsOn, endsOn: season.endsOn }
      });
      return season;
    });
  } catch (error) {
    return translateConstraint(error);
  }
}

export async function updateSeason(actor: AuditActor, id: string, body: SeasonBody): Promise<Season> {
  try {
    return await inTransaction(async (client) => {
      const current = await client.query<SeasonRow>(`SELECT ${SEASON_COLUMNS} FROM seasons WHERE id = $1 FOR UPDATE`, [id]);
      if (!current.rows[0]) throw new HttpError(404, "Temporada não encontrada.");
      const before = toSeason(current.rows[0]);
      await assertFree(client, body, id);
      const updated = await client.query<SeasonRow>(
        `UPDATE seasons SET name = $2, starts_on = $3, ends_on = $4, updated_at = now() WHERE id = $1 RETURNING ${SEASON_COLUMNS}`,
        [id, body.name, body.startsOn, body.endsOn]
      );
      const season = toSeason(updated.rows[0]);
      const changes = diffFields(
        { name: before.name, startsOn: before.startsOn, endsOn: before.endsOn },
        { name: season.name, startsOn: season.startsOn, endsOn: season.endsOn }
      );
      if (Object.keys(changes).length > 0) {
        await recordAudit(client, actor, { action: "season_updated", target: { type: "season", id }, details: { name: season.name, changes } });
      }
      return season;
    });
  } catch (error) {
    return translateConstraint(error);
  }
}
