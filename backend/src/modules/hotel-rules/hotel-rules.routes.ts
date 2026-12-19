import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { auditActor } from "../audit/audit.service.js";
import { getHotelRules, updateHotelRules } from "./hotel-rules.service.js";

export const hotelRulesBodySchema = z.object({
  rules: z.array(z.string().trim().min(3, "Cada regra precisa de pelo menos 3 caracteres.").max(300, "Cada regra tem no máximo 300 caracteres."))
    .min(1, "Deixe pelo menos uma regra.")
    .max(30, "No máximo 30 regras.")
}).strict();

export const hotelRulesRouter = Router();

hotelRulesRouter.get("/hotel-rules", asyncHandler(async (_req, res) => {
  res.json({ rules: await getHotelRules() });
}));

hotelRulesRouter.put("/hotel-rules", requireRole("admin"), validate({ body: hotelRulesBodySchema }), asyncHandler(async (req, res) => {
  res.json({ rules: await updateHotelRules(auditActor(req), req.body.rules) });
}));
