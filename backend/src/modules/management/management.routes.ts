import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { monthRange, monthReport, type MonthRange } from "./management.service.js";

export const managementRouter = Router();

// Números de gestão são só do gerente.
managementRouter.use("/management", requireRole("admin"));

const monthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use o formato AAAA-MM.").optional()
});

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
