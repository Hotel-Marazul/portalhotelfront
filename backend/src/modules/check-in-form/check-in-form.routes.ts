import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { resendSignatureLink, sendSignedInBackground } from "../signatures/delivery.js";
import { sendSignatureLinkByWhatsapp } from "../stay-statement/delivery.service.js";
import { sendCheckInFormByWhatsapp } from "./check-in-form.delivery.js";
import { checkInFormFileName, renderCheckInFormPdf } from "./check-in-form.pdf.js";
import {
  getCheckInFormState, loadCheckInFormForPdf, requestCheckInFormSignature, signCheckInFormByToken, viewCheckInFormByToken
} from "./check-in-form.service.js";

export const checkInFormRouter = Router();

const reservationParamSchema = z.object({ id: z.string().uuid() });

const linkBodySchema = z.object({ url: z.string().trim().min(10).max(500) }).strict();

// Ficha de entrada em PDF: qualquer perfil, a partir do dia da entrada.
checkInFormRouter.get(
  "/reservations/:id/check-in-form.pdf",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    const { content, term } = await loadCheckInFormForPdf(req.params.id);
    const pdf = await renderCheckInFormPdf(content, term);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${checkInFormFileName(content)}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(pdf);
  })
);

// Pedido de assinatura da ficha: devolve o link para o QR code (o token só existe nesta resposta).
checkInFormRouter.post(
  "/reservations/:id/check-in-form/signature-requests",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    const request = await requestCheckInFormSignature(req.user?.id ?? null, req.params.id);
    // Depois do commit: o link já vale pelo QR code mesmo se o WhatsApp falhar.
    const whatsapp = await sendSignatureLinkByWhatsapp(req.user?.id ?? null, req.params.id, request.url, "check_in_form");
    res.status(201).json({ url: request.url, expiresAt: request.expiresAt, whatsapp });
  })
);

// Situação da ficha, consultada pela recepção enquanto o titular assina.
checkInFormRouter.get(
  "/reservations/:id/check-in-form/signature",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await getCheckInFormState(req.params.id));
  })
);

// Reenvia pelo WhatsApp o link em aberto (o que o diálogo mostra). Resultado sempre 200 quando o link vale.
checkInFormRouter.post(
  "/reservations/:id/check-in-form/signature-link/whatsapp",
  validate({ params: reservationParamSchema, body: linkBodySchema }),
  asyncHandler(async (req, res) => {
    res.json(await resendSignatureLink("check_in_form", req.user?.id ?? null, req.params.id, req.body.url));
  })
);

// Ficha em PDF pelo WhatsApp do hotel: o resultado vem sempre com 200 (enviada, pulada ou falhou).
checkInFormRouter.post(
  "/reservations/:id/check-in-form/whatsapp",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await sendCheckInFormByWhatsapp(req.user?.id ?? null, req.params.id));
  })
);

/**
 * Página da ficha no celular do titular, sem login. O token vai no corpo, nunca no caminho,
 * para não aparecer no log de acesso.
 */
export const publicCheckInFormRouter = Router();

publicCheckInFormRouter.use("/check-in-form", rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Link inválido.");

publicCheckInFormRouter.post(
  "/check-in-form/view",
  validate({ body: z.object({ token: tokenSchema }).strict() }),
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await viewCheckInFormByToken(req.body.token));
  })
);

publicCheckInFormRouter.post(
  "/check-in-form/sign",
  validate({ body: z.object({ token: tokenSchema, signature: z.string().min(100).max(90_000) }).strict() }),
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await signCheckInFormByToken(req.body.token, req.body.signature, {
      ip: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null
    });
    res.json({ signedAt: result.signedAt, holderName: result.holderName });
    // Depois do COMMIT e da resposta: a ficha assinada vai para o WhatsApp do titular.
    sendSignedInBackground("check_in_form", result.reservationId, () => sendCheckInFormByWhatsapp(null, result.reservationId));
  })
);
