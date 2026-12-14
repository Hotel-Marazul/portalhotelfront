import express from "express";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import { registerSecurityMiddlewares } from "./middlewares/security.js";
import { apiRouter } from "./routes/index.js";
import { assistantToolsRouter } from "./modules/assistant/assistant.tools.routes.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", env.TRUST_PROXY_HOPS);

  registerSecurityMiddlewares(app);

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      uptime: process.uptime()
    });
  });

  app.use("/api", apiRouter);
  // Consultas do agente da recepção: fora de /api, o Caddy não encaminha (só a rede interna).
  app.use("/internal/assistant-tools", assistantToolsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
