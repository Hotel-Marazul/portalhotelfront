import { Router } from "express";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { canManage } from "../../types/auth.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { auditActor } from "../audit/audit.service.js";
import { itemBodySchema, itemIdParamSchema, itemsQuerySchema } from "./consumptions.schema.js";
import { createItem, listItems, setItemActive, updateItem } from "./items.service.js";

export const consumptionsRouter = Router();

// A recepção vê os itens ativos para lançar; só o Gerente (e o Administrador) cadastra e muda preço.
consumptionsRouter.get("/consumption-items", validate({ query: itemsQuerySchema }), asyncHandler(async (req, res) => {
  const includeInactive = canManage(req.user?.role) && (req.query as { includeInactive?: string }).includeInactive === "true";
  res.json(await listItems(includeInactive));
}));

consumptionsRouter.post("/consumption-items", requireRole("admin"), validate({ body: itemBodySchema }), asyncHandler(async (req, res) => {
  res.status(201).json(await createItem(auditActor(req), req.body));
}));

consumptionsRouter.put(
  "/consumption-items/:id",
  requireRole("admin"),
  validate({ params: itemIdParamSchema, body: itemBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateItem(auditActor(req), req.params.id, req.body));
  })
);

for (const [path, active] of [["deactivate", false], ["reactivate", true]] as const) {
  consumptionsRouter.post(
    `/consumption-items/:id/${path}`,
    requireRole("admin"),
    validate({ params: itemIdParamSchema }),
    asyncHandler(async (req, res) => {
      res.json(await setItemActive(auditActor(req), req.params.id, active));
    })
  );
}
