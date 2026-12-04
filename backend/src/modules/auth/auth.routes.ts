import { Router } from "express";
import rateLimit from "express-rate-limit";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { loginBodySchema } from "./auth.schema.js";
import { login } from "./auth.service.js";
import { env } from "../../config/env.js";
import { query } from "../../db/client.js";
import { requestTokens } from "../../middlewares/auth.middleware.js";
import { verifyAccessToken } from "../../utils/jwt.js";

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  // A recepção inteira sai pelo mesmo IP: só erros contam, para um acerto não bloquear o colega.
  skipSuccessfulRequests: true,
  message: { flag: false, message: "Muitas tentativas de login. Tente novamente em 15 minutos." }
});

export const authRouter = Router();

authRouter.post(
  "/User/login",
  loginRateLimit,
  validate({ body: loginBodySchema }),
  asyncHandler(async (req, res) => {
    const result = await login(req.body.email, req.body.password, {
      ip: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null
    });
    const { token, ...publicResult } = result;

    res.cookie(env.AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/"
    });

    res.status(200).json(publicResult);
  })
);

authRouter.post("/User/logout", asyncHandler(async (req, res) => {
  // Apagar o cookie não basta: uma cópia do token valeria até expirar. Aumentar a versão
  // da sessão derruba todas as sessões abertas da conta. Token inválido ou antigo só sai.
  // Bearer vencido junto com cookie válido não pode deixar a sessão do cookie viva.
  for (const token of requestTokens(req)) {
    let claims: ReturnType<typeof verifyAccessToken> | null = null;
    try { claims = verifyAccessToken(token); } catch { claims = null; }
    if (claims) {
      await query("UPDATE users SET session_version = session_version + 1 WHERE id::text = $1 AND session_version = $2", [claims.id, claims.sessionVersion]);
    }
  }

  res.clearCookie(env.AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/"
  });

  res.status(200).json({ flag: true, message: "Logout realizado com sucesso." });
}));
