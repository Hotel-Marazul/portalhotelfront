import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSignedInBackground } from "../signatures/delivery.js";
import { sendStatementByWhatsapp } from "./delivery.service.js";
import { signByToken, viewByToken } from "./signature.service.js";

/**
 * Página de assinatura do hóspede, sem login. O token vai no corpo, nunca no caminho,
 * para não aparecer no log de acesso.
 */
export const publicSignatureRouter = Router();

publicSignatureRouter.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Link inválido.");

publicSignatureRouter.post(
  "/statement-signature/view",
  validate({ body: z.object({ token: tokenSchema }).strict() }),
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await viewByToken(req.body.token));
  })
);

publicSignatureRouter.post(
  "/statement-signature/sign",
  validate({ body: z.object({ token: tokenSchema, signature: z.string().min(100).max(90_000) }).strict() }),
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await signByToken(req.body.token, req.body.signature, {
      ip: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null
    });
    const { reservationId, ...answer } = result;
    res.json(answer);
    // Depois do COMMIT e da resposta: o extrato com o termo assinado vai para o WhatsApp do hóspede.
    sendSignedInBackground("statement", reservationId, () => sendStatementByWhatsapp(null, reservationId));
  })
);
