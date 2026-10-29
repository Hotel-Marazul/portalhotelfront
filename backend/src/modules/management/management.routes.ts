import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { managementCsv } from "./management-csv.js";
import { addCivilDays, isCivilDate, MAX_PERIOD_DAYS, monthEndExclusive, monthStart, periodDayCount } from "./management-metrics.js";
import { attention, bookedAhead, periodRange, periodReport, updateRevenueGoal, type PeriodRange } from "./management.service.js";

export const managementRouter = Router();

// Números de gestão são só do gerente.
managementRouter.use("/management", requireRole("admin"));

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use o formato AAAA-MM.");
const dateSchema = z.string().refine(isCivilDate, "Use o formato AAAA-MM-DD.");
const periodQuerySchema = z.object({ from: dateSchema.optional(), to: dateSchema.optional() });
const goalParamsSchema = z.object({ month: monthSchema });
const goalBodySchema = z.object({
  amount: z.number().positive("A meta precisa ser maior que zero.").max(9_999_999_999.99).nullable()
}).strict();

/** Sem datas, o mês atual; com datas, [from, to] dentro dos limites e com no máximo 366 dias. */
function resolvePeriod(query: { from?: string; to?: string }, range: PeriodRange) {
  if (!query.from !== !query.to) throw new HttpError(400, "Informe o início e o fim do período.");
  const from = query.from ?? monthStart(range.currentMonth);
  const to = query.to ?? addCivilDays(monthEndExclusive(range.currentMonth), -1);
  if (from > to) throw new HttpError(400, "O início precisa ser antes do fim.");
  if (from < range.firstDay || to > range.lastDay) {
    throw new HttpError(400, `Escolha datas entre ${range.firstDay} e ${range.lastDay}.`);
  }
  if (periodDayCount(from, to) > MAX_PERIOD_DAYS) throw new HttpError(400, `O período pode ter no máximo ${MAX_PERIOD_DAYS} dias.`);
  return { from, to };
}

function resolveMonth(value: string | undefined, range: PeriodRange) {
  const month = value ?? range.currentMonth;
  if (month < range.firstMonth || month > range.lastMonth) {
    throw new HttpError(400, `Escolha um mês entre ${range.firstMonth} e ${range.lastMonth}.`);
  }
  return month;
}

managementRouter.get(
  "/management/period",
  validate({ query: periodQuerySchema }),
  asyncHandler(async (req, res) => {
    const range = await periodRange();
    const { from, to } = resolvePeriod(req.query as { from?: string; to?: string }, range);
    res.json(await periodReport(from, to, range));
  })
);

managementRouter.put(
  "/management/goals/:month",
  validate({ params: goalParamsSchema, body: goalBodySchema }),
  asyncHandler(async (req, res) => {
    const range = await periodRange();
    const month = resolveMonth(req.params.month, range);
    res.json(await updateRevenueGoal(month, req.body.amount, req.user?.id ?? null));
  })
);

managementRouter.get(
  "/management/booked-ahead",
  asyncHandler(async (_req, res) => {
    res.json(await bookedAhead());
  })
);

managementRouter.get(
  "/management/attention",
  asyncHandler(async (_req, res) => {
    res.json(await attention());
  })
);

managementRouter.get(
  "/management/export",
  validate({ query: periodQuerySchema }),
  asyncHandler(async (req, res) => {
    const range = await periodRange();
    const { from, to } = resolvePeriod(req.query as { from?: string; to?: string }, range);
    const report = await periodReport(from, to, range);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gestao-${from.slice(0, 7)}.csv"`);
    res.send(managementCsv(report.daily, report.categories));
  })
);
