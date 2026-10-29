import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { managementCsv } from "./management-csv.js";
import { attention, bookedAhead, monthRange, monthReport, updateRevenueGoal, type MonthRange } from "./management.service.js";

export const managementRouter = Router();

// Números de gestão são só do gerente.
managementRouter.use("/management", requireRole("admin"));

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use o formato AAAA-MM.");
const monthQuerySchema = z.object({ month: monthSchema.optional() });
const goalParamsSchema = z.object({ month: monthSchema });
const goalBodySchema = z.object({
  amount: z.number().positive("A meta precisa ser maior que zero.").max(9_999_999_999.99).nullable()
}).strict();

function resolveMonth(value: string | undefined, range: MonthRange) {
  const month = value ?? range.currentMonth;
  if (month < range.firstMonth || month > range.lastMonth) {
    throw new HttpError(400, `Escolha um mês entre ${range.firstMonth} e ${range.lastMonth}.`);
  }
  return month;
}

managementRouter.get(
  "/management/month",
  validate({ query: monthQuerySchema }),
  asyncHandler(async (req, res) => {
    const range = await monthRange();
    const month = resolveMonth(req.query.month as string | undefined, range);
    res.json(await monthReport(month, range));
  })
);

managementRouter.put(
  "/management/goals/:month",
  validate({ params: goalParamsSchema, body: goalBodySchema }),
  asyncHandler(async (req, res) => {
    const range = await monthRange();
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
  validate({ query: monthQuerySchema }),
  asyncHandler(async (req, res) => {
    const range = await monthRange();
    const month = resolveMonth(req.query.month as string | undefined, range);
    const report = await monthReport(month, range);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gestao-${month}.csv"`);
    res.send(managementCsv(report.days, report.categories));
  })
);
