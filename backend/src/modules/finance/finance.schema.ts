import { z } from "zod";

const MAX_SEASON_DAYS = 366;

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD.")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), "Data inválida.");

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const idParamSchema = z.object({ id: z.string().uuid() });

/** O fim é exclusivo: "01/12 a 01/03" vale para check-ins até 28/02. */
export const seasonBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  startsOn: isoDate,
  endsOn: isoDate
}).superRefine((season, context) => {
  const days = daysBetween(season.startsOn, season.endsOn);
  if (days <= 0) context.addIssue({ code: z.ZodIssueCode.custom, path: ["endsOn"], message: "O fim precisa ser depois do início." });
  if (days > MAX_SEASON_DAYS) context.addIssue({ code: z.ZodIssueCode.custom, path: ["endsOn"], message: "Uma temporada vai até um ano." });
});

export type SeasonBody = z.infer<typeof seasonBodySchema>;

export const summaryQuerySchema = z.object({ seasonId: z.string().uuid().optional() });
