import { Router } from "express";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { canManage } from "../../types/auth.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { auditActor } from "../audit/audit.service.js";
import {
  cancelBodySchema, consumptionParamSchema, itemBodySchema, itemIdParamSchema, itemsQuerySchema, launchBodySchema, reservationParamSchema
} from "./consumptions.schema.js";
import { cancelConsumption, launchConsumption, listLaunches } from "./launches.service.js";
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

// Lançar e cancelar consumo: qualquer perfil, com o registro no histórico da reserva.
consumptionsRouter.get(
  "/reservations/:id/consumptions",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await listLaunches(req.params.id));
  })
);

consumptionsRouter.post(
  "/reservations/:id/consumptions",
  validate({ params: reservationParamSchema, body: launchBodySchema }),
  asyncHandler(async (req, res) => {
    const { launch, created } = await launchConsumption(req.user?.id ?? null, req.params.id, req.body);
    res.status(created ? 201 : 200).json(launch);
  })
);

consumptionsRouter.post(
  "/reservations/:id/consumptions/:consumptionId/cancel",
  validate({ params: consumptionParamSchema, body: cancelBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await cancelConsumption(req.user?.id ?? null, req.params.id, req.params.consumptionId, req.body.reason));
  })
);
