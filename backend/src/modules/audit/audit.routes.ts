import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AUDIT_ACTIONS } from "./audit.types.js";

const MAX_PERIOD_DAYS = 92;
const DEFAULT_PERIOD_DAYS = 30;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "Data inválida.");

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function todayInHotel(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.HOTEL_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function shiftDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Validado antes de qualquer consulta: página grande demais ou período longo demais dá 400.
export const auditEventsQuerySchema = z.object({
  action: z.enum(AUDIT_ACTIONS).optional(),
  userId: z.string().uuid().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0)
}).transform((query, context) => {
  const to = query.to ?? todayInHotel();
  const from = query.from ?? shiftDays(to, -(DEFAULT_PERIOD_DAYS - 1));
  const span = daysBetween(from, to);
  if (span < 0) context.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: "O início precisa ser antes do fim." });
  if (span >= MAX_PERIOD_DAYS) context.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: `O período vai até ${MAX_PERIOD_DAYS} dias.` });
  return { ...query, from, to };
});

type AuditEventsQuery = z.output<typeof auditEventsQuerySchema>;

interface AuditRow {
  id: string;
  occurred_at: Date;
  action: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  target_type: string | null;
  target_id: string | null;
  target_name: string | null;
  ip: string | null;
  user_agent: string | null;
  details: Record<string, unknown>;
  total: string;
}

export const auditRouter = Router();

auditRouter.get(
  "/audit-events",
  requireRole("platform_admin"),
  validate({ query: auditEventsQuerySchema }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as AuditEventsQuery;
    // Dias no fuso do hotel; o fim é inclusivo.
    const result = await pool.query<AuditRow>(
      `SELECT e.id, e.occurred_at, e.action, e.actor_user_id, e.actor_email, actor.name AS actor_name,
              e.target_type, e.target_id, target_user.name AS target_name,
              e.ip, e.user_agent, e.details, COUNT(*) OVER () AS total
       FROM audit_events e
       LEFT JOIN users actor ON actor.id = e.actor_user_id
       LEFT JOIN users target_user ON e.target_type = 'user' AND target_user.id::text = e.target_id
       WHERE e.occurred_at >= ($1::date)::timestamp AT TIME ZONE $3
         AND e.occurred_at < ($2::date + 1)::timestamp AT TIME ZONE $3
         AND ($4::text IS NULL OR e.action = $4)
         AND ($5::uuid IS NULL OR e.actor_user_id = $5 OR (e.target_type = 'user' AND e.target_id = $5::text))
       ORDER BY e.occurred_at DESC, e.id DESC
       LIMIT $6 OFFSET $7`,
      [query.from, query.to, env.HOTEL_TIMEZONE, query.action ?? null, query.userId ?? null, query.limit, query.offset]
    );
    res.json({
      items: result.rows.map((row) => ({
        id: row.id,
        occurredAt: row.occurred_at.toISOString(),
        action: row.action,
        actor: row.actor_user_id || row.actor_email ? { id: row.actor_user_id, email: row.actor_email, name: row.actor_name } : null,
        target: row.target_type ? { type: row.target_type, id: row.target_id, name: row.target_name } : null,
        ip: row.ip,
        userAgent: row.user_agent,
        details: row.details
      })),
      total: Number(result.rows[0]?.total ?? 0),
      limit: query.limit,
      offset: query.offset,
      from: query.from,
      to: query.to
    });
  })
);
