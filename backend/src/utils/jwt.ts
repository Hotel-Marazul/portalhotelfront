import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AuthUser, isUserRole } from "../types/auth.js";

interface TokenPayload {
  aud?: unknown;
  sub?: unknown;
  email?: unknown;
  role?: unknown;
  ver?: unknown;
}

/** O que o token afirma. Papel e situação valem do banco: o authMiddleware confere. */
export interface AccessTokenClaims extends AuthUser {
  sessionVersion: number;
}

/**
 * `sessionVersion` é o `users.session_version` no momento da emissão. O padrão 0 é o
 * valor inicial da coluna, usado pelos testes; o login sempre passa o valor lido do banco.
 */
export function signAccessToken(user: AuthUser, sessionVersion = 0): string {
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    ver: sessionVersion
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"]
  });
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Invalid token payload.");
  }

  const typedPayload = payload as TokenPayload;
  // Token com audiência (ex.: o das ferramentas do assistente) nunca vale como sessão.
  if (typedPayload.aud !== undefined) throw new Error("Invalid token payload.");
  if (
    typeof typedPayload.sub !== "string" ||
    typeof typedPayload.email !== "string" ||
    !isUserRole(typedPayload.role) ||
    // Token emitido antes do claim `ver` existir: a pessoa entra de novo uma vez.
    !Number.isInteger(typedPayload.ver)
  ) {
    throw new Error("Invalid token payload.");
  }

  return {
    id: typedPayload.sub,
    email: typedPayload.email,
    role: typedPayload.role,
    sessionVersion: typedPayload.ver as number
  };
}
