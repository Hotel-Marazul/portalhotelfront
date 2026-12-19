import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { renderStatementPdf, statementFileName } from "./statement.pdf.js";
import { resendSignatureLink } from "../signatures/delivery.js";
import { sendSignatureLinkByWhatsapp, sendStatementByWhatsapp } from "./delivery.service.js";
import { getSignatureState, requestSignature, statementTermFor } from "./signature.service.js";
import { assertStatementAvailable, loadStatementData } from "./statement.service.js";

export const stayStatementRouter = Router();

const reservationParamSchema = z.object({ id: z.string().uuid() });

// Extrato da estadia: qualquer perfil, com o hóspede em casa ou depois do check-out.
stayStatementRouter.get(
  "/reservations/:id/statement.pdf",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    const data = await loadStatementData(req.params.id, await statementTermFor(req.params.id));
    assertStatementAvailable(data);
    const pdf = await renderStatementPdf(data);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${statementFileName(data)}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(pdf);
  })
);

// Pedido de assinatura do termo: devolve o link para o QR code (o token só existe nesta resposta).
stayStatementRouter.post(
  "/reservations/:id/statement/signature-requests",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    const request = await requestSignature(req.user?.id ?? null, req.params.id);
    // Depois do commit: o link já vale pelo QR code mesmo se o WhatsApp falhar.
    const whatsapp = await sendSignatureLinkByWhatsapp(req.user?.id ?? null, req.params.id, request.url);
    res.status(201).json({ url: request.url, expiresAt: request.expiresAt, whatsapp });
  })
);

// Reenvia pelo WhatsApp o link em aberto (o que o diálogo mostra).
stayStatementRouter.post(
  "/reservations/:id/statement/signature-link/whatsapp",
  validate({ params: reservationParamSchema, body: z.object({ url: z.string().trim().min(10).max(500) }).strict() }),
  asyncHandler(async (req, res) => {
    res.json(await resendSignatureLink("statement", req.user?.id ?? null, req.params.id, req.body.url));
  })
);

// Situação do termo, consultada pela recepção enquanto o hóspede assina.
stayStatementRouter.get(
  "/reservations/:id/statement/signature",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await getSignatureState(req.params.id));
  })
);

// Extrato pelo WhatsApp do hotel: o resultado vem sempre com 200 (enviado, pulado ou falhou).
stayStatementRouter.post(
  "/reservations/:id/statement/whatsapp",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await sendStatementByWhatsapp(req.user?.id ?? null, req.params.id));
  })
);
