import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { renderStatementPdf, statementFileName } from "./statement.pdf.js";
import { assertStatementAvailable, loadStatementData } from "./statement.service.js";

export const stayStatementRouter = Router();

const reservationParamSchema = z.object({ id: z.string().uuid() });

// Extrato da estadia: qualquer perfil, com o hóspede em casa ou depois do check-out.
stayStatementRouter.get(
  "/reservations/:id/statement.pdf",
  validate({ params: reservationParamSchema }),
  asyncHandler(async (req, res) => {
    const data = await loadStatementData(req.params.id, { kind: "blank" });
    assertStatementAvailable(data);
    const pdf = await renderStatementPdf(data);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${statementFileName(data)}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(pdf);
  })
);
