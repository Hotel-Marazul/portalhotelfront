import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";
import { isUserRole, type UserRole } from "../../types/auth.js";

// Token das ferramentas do agente (add-reception-assistant-agent): só leitura, 2 minutos,
// ligado a uma pergunta (jti). O `aud` o separa do token de sessão: o authMiddleware
// recusa qualquer token com `aud`, e estas rotas recusam o token de sessão.
export const TOOL_TOKEN_AUDIENCE = "assistant-tools";
export const TOOL_TOKEN_SCOPE = "assistant:read";
export const TOOL_TOKEN_TTL_SECONDS = 120;

export interface ToolTokenClaims { userId: string; role: UserRole; turnId: string }

export function signToolToken(claims: ToolTokenClaims): string {
  return jwt.sign({ sub: claims.userId, role: claims.role, scope: TOOL_TOKEN_SCOPE }, env.JWT_SECRET, {
    algorithm: "HS256", audience: TOOL_TOKEN_AUDIENCE, jwtid: claims.turnId, expiresIn: TOOL_TOKEN_TTL_SECONDS
  });
}

export function verifyToolToken(token: string): ToolTokenClaims {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], audience: TOOL_TOKEN_AUDIENCE });
  if (typeof payload !== "object" || payload === null) throw new Error("Invalid tool token.");
  const { sub, role, scope, jti } = payload as Record<string, unknown>;
  if (typeof sub !== "string" || !isUserRole(role) || scope !== TOOL_TOKEN_SCOPE || typeof jti !== "string") {
    throw new Error("Invalid tool token.");
  }
  return { userId: sub, role, turnId: jti };
}
