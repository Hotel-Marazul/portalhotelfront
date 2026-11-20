import { Router } from "express";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { auditActor } from "../audit/audit.service.js";
import { idParamSchema, seasonBodySchema, summaryQuerySchema } from "./finance.schema.js";
import { financeSummary } from "./finance.service.js";
import { createExpenseBodySchema, expensesQuerySchema, updateExpenseBodySchema, voidExpenseBodySchema, type ExpenseStatus } from "./expenses.schema.js";
import { createExpense, listExpenses, updateExpense, voidExpense } from "./expenses.service.js";
import { createSeason, listSeasons, updateSeason } from "./seasons.service.js";

export const financeRouter = Router();

// Tudo do Financeiro é só do Administrador.
const onlyAdministrator = requireRole("platform_admin");

financeRouter.get("/seasons", onlyAdministrator, asyncHandler(async (_req, res) => {
  res.json(await listSeasons());
}));

financeRouter.post("/seasons", onlyAdministrator, validate({ body: seasonBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await createSeason(auditActor(req), req.body));
}));

financeRouter.patch(
  "/seasons/:id",
  onlyAdministrator,
  validate({ params: idParamSchema, body: seasonBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateSeason(auditActor(req), req.params.id, req.body));
  })
);

financeRouter.get("/finance/summary", onlyAdministrator, validate({ query: summaryQuerySchema }), asyncHandler(async (req, res) => {
  res.json(await financeSummary((req.query as { seasonId?: string }).seasonId));
}));

financeRouter.get("/expenses", onlyAdministrator, validate({ query: expensesQuerySchema }), asyncHandler(async (req, res) => {
  const query = req.query as { seasonId: string; status?: ExpenseStatus };
  res.json(await listExpenses(query.seasonId, query.status));
}));

financeRouter.post("/expenses", onlyAdministrator, validate({ body: createExpenseBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await createExpense(auditActor(req), req.body));
}));

financeRouter.patch(
  "/expenses/:id",
  onlyAdministrator,
  validate({ params: idParamSchema, body: updateExpenseBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateExpense(auditActor(req), req.params.id, req.body));
  })
);

financeRouter.post(
  "/expenses/:id/void",
  onlyAdministrator,
  validate({ params: idParamSchema, body: voidExpenseBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await voidExpense(auditActor(req), req.params.id, req.body.reason));
  })
);
