import { ratePlansRouter } from '../modules/rate-plans/rate-plans.routes.js';
import { Router } from "express";
import { authRouter } from "../modules/auth/auth.routes.js";
import { categoriesRouter } from "../modules/categories/categories.routes.js";
import { clientsRouter } from "../modules/clients/clients.routes.js";
import { deactivationRouter } from "../modules/deactivation/deactivation.routes.js";
import { managementRouter } from "../modules/management/management.routes.js";
import { pricingRulesRouter } from "../modules/pricing-rules/pricing-rules.routes.js";
import { reservationsRouter } from "../modules/reservations/reservations.routes.js";
import { roomsRouter } from "../modules/rooms/rooms.routes.js";
import { whatsappRouter } from "../modules/whatsapp/whatsapp.routes.js";
import { whatsappWebhookRouter } from "../modules/whatsapp/whatsapp-webhook.routes.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { assistantRouter } from "../modules/assistant/assistant.routes.js";
import { usersRouter } from "../modules/users/users.routes.js";
import { auditRouter } from "../modules/audit/audit.routes.js";
import { financeRouter } from "../modules/finance/finance.routes.js";
import { consumptionsRouter } from "../modules/consumptions/consumptions.routes.js";
import { hotelRulesRouter } from "../modules/hotel-rules/hotel-rules.routes.js";
import { cepRouter } from "../modules/cep/cep.routes.js";
import { stayStatementRouter } from "../modules/stay-statement/stay-statement.routes.js";
import { publicSignatureRouter } from "../modules/stay-statement/public-signature.routes.js";
import { checkInFormRouter, publicCheckInFormRouter } from "../modules/check-in-form/check-in-form.routes.js";

export const apiRouter = Router();

apiRouter.use(authRouter);
apiRouter.use("/whatsapp", whatsappWebhookRouter);
// Assinatura do termo pelo celular do hóspede: sem login, só com o token do link.
apiRouter.use("/public", publicSignatureRouter);
// Ficha de entrada assinada pelo celular do titular, no mesmo esquema.
apiRouter.use("/public", publicCheckInFormRouter);
apiRouter.use(authMiddleware);
apiRouter.use("/assistant", assistantRouter);

apiRouter.get("/User/me", (req, res) => {
  if (!req.user) {
    res.status(401).json({ message: "Sessão de usuário não encontrada." });
    return;
  }
  res.json({
    id: req.user.id,
    email: req.user.email,
    role: req.user.role,
    name: req.account?.name ?? "",
    mustChangePassword: req.account?.mustChangePassword ?? false
  });
});

apiRouter.use("/whatsapp", whatsappRouter);
apiRouter.use(deactivationRouter);
apiRouter.use(categoriesRouter);
apiRouter.use(ratePlansRouter);
apiRouter.use(clientsRouter);
apiRouter.use(pricingRulesRouter);
apiRouter.use(roomsRouter);
apiRouter.use(reservationsRouter);
apiRouter.use(managementRouter);
apiRouter.use(usersRouter);
apiRouter.use(auditRouter);
apiRouter.use(financeRouter);
apiRouter.use(consumptionsRouter);
apiRouter.use(hotelRulesRouter);
apiRouter.use(cepRouter);
apiRouter.use(stayStatementRouter);
apiRouter.use(checkInFormRouter);
