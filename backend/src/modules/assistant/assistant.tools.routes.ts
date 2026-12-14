import { timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import { env } from "../../config/env.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { verifyToolToken } from "./assistant.tool-token.js";
import { activeTurn, MAX_TOOL_CALLS_PER_TURN, type AssistantTurn } from "./assistant.turns.js";
import { availabilityTool, dayTool, openReservationTool, searchTool } from "./assistant.tools.js";

// Montado em /internal/assistant-tools, fora de /api: o Caddy só encaminha /api e /health,
// então só o agents, pela rede do Compose, chega aqui.
declare module "express-serve-static-core" { interface Request { assistantTurn?: AssistantTurn } }

function sameKey(given: string | undefined, expected: string | undefined) {
  if (!given || !expected) return false;
  const a = Buffer.from(given); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireToolAccess(req: Request, res: Response, next: NextFunction) {
  const deny = () => res.status(401).json({ message: "Acesso negado." });
  if (!sameKey(req.header("x-api-key") ?? undefined, env.AGENTS_API_KEY)) return void deny();
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) return void deny();
  try {
    const claims = verifyToolToken(header.slice("Bearer ".length));
    const turn = activeTurn(claims.turnId);
    if (!turn || turn.userId !== claims.userId || turn.role !== claims.role) return void deny();
    if (turn.calls.length >= MAX_TOOL_CALLS_PER_TURN) {
      res.status(429).json({ message: "Limite de consultas desta pergunta atingido." });
      return;
    }
    req.assistantTurn = turn;
    next();
  } catch { deny(); }
}

type Tool = (turn: AssistantTurn, input: unknown) => Promise<{ model: unknown; card: unknown }>;
function run(name: string, tool: Tool) {
  return asyncHandler(async (req, res) => {
    const turn = req.assistantTurn!;
    const started = Date.now();
    turn.calls.push(name);
    try {
      const { model, card } = await tool(turn, req.body ?? {});
      // A pergunta pode ter terminado (tempo esgotado) enquanto a consulta rodava.
      if (card && activeTurn(turn.id) === turn) turn.cards.push(card as AssistantTurn["cards"][number]);
      res.setHeader("Cache-Control", "no-store");
      res.json(model);
      console.info(JSON.stringify({ event: "assistant_tool", tool: name, status: 200, durationMs: Date.now() - started }));
    } catch (error) {
      const status = error instanceof ZodError ? 400 : error instanceof HttpError ? error.statusCode : 500;
      console.warn(JSON.stringify({ event: "assistant_tool", tool: name, status, durationMs: Date.now() - started }));
      if (error instanceof ZodError) throw new HttpError(400, "Parâmetros inválidos para a consulta.");
      throw error;
    }
  });
}

export const assistantToolsRouter = Router();
assistantToolsRouter.use(requireToolAccess);
assistantToolsRouter.post("/availability", run("availability", availabilityTool));
assistantToolsRouter.post("/day", run("day", dayTool));
assistantToolsRouter.post("/reservations/search", run("search", searchTool));
assistantToolsRouter.post("/reservations/open", run("open_reservation", (turn) => openReservationTool(turn)));
