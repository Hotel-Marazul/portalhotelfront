import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { messageSchema } from "./assistant.contract.js";
import { AssistantFailure, assistantAvailable, assistantMessage } from "./assistant.service.js";

export const assistantRouter = Router();
assistantRouter.get("/status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ enabled: assistantAvailable(), mode: "read-only" });
});
assistantRouter.post("/messages", validate({ body: messageSchema }), asyncHandler(async (req, res) => {
  if (!assistantAvailable()) throw new HttpError(503, "O assistente está desativado ou ainda não foi configurado.");
  const controller = new AbortController();
  // O agente tem 50 s; o backend espera um pouco mais para receber o erro dele.
  const timer = setTimeout(() => controller.abort(), 55_000);
  const disconnect = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", disconnect);
  const started = Date.now();
  try {
    const { response, tools } = await assistantMessage(req.user!, req.body, controller.signal);
    res.setHeader("Cache-Control", "no-store");
    res.json(response);
    console.info(JSON.stringify({ event: "assistant_turn", requestId: req.body.requestId, outcome: "ok", tools, cards: response.cards.length, durationMs: Date.now() - started }));
  } catch (error) {
    const status = error instanceof HttpError ? error.statusCode : controller.signal.aborted ? 504 : 502;
    const reason = error instanceof AssistantFailure ? error.reason : error instanceof HttpError ? "rejected" : controller.signal.aborted ? undefined : "unexpected";
    console.warn(JSON.stringify({ event: "assistant_turn", requestId: req.body.requestId, outcome: controller.signal.aborted ? "cancelled_or_timeout" : "failed", status, reason, durationMs: Date.now() - started }));
    throw error instanceof HttpError ? error : new HttpError(status, controller.signal.aborted ? "A consulta foi interrompida ou demorou além do limite." : "Não foi possível consultar o assistente agora.");
  } finally { clearTimeout(timer); res.off("close", disconnect); }
}));
