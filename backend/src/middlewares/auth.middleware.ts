import { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { query } from "../db/client.js";
import type { UserRole } from "../types/auth.js";
import { verifyAccessToken, type AccessTokenClaims } from "../utils/jwt.js";

function getCookieValue(cookieHeader: string | undefined, cookieName: string): string | null {
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(";").map((part) => part.trim());
  const prefix = `${cookieName}=`;
  const found = cookies.find((cookie) => cookie.startsWith(prefix));
  if (!found) return null;

  try {
    return decodeURIComponent(found.slice(prefix.length));
  } catch {
    return null;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SessionRow {
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  must_change_password: boolean;
  session_version: number;
}

// Com senha provisória, só a consulta da sessão e a troca de senha (o logout fica antes do middleware).
const ALLOWED_WITH_PROVISIONAL_PASSWORD = new Set(["GET /User/me", "POST /account/password"]);

function rejectSession(res: Response): void {
  res.clearCookie(env.AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/"
  });
  res.status(401).json({ message: "Token inválido ou expirado." });
}

function bearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  return authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;
}

/** Token da requisição: cabeçalho Bearer antes do cookie, como o resto da API aceita. */
export function requestToken(req: Request): string | null {
  return bearerToken(req) ?? getCookieValue(req.headers.cookie, env.AUTH_COOKIE_NAME);
}

/** Todos os tokens enviados (Bearer e cookie), para o logout revogar qualquer um válido. */
export function requestTokens(req: Request): string[] {
  return [bearerToken(req), getCookieValue(req.headers.cookie, env.AUTH_COOKIE_NAME)].filter((token): token is string => Boolean(token));
}

/**
 * Confere a assinatura do token e, a cada requisição, a situação do usuário no banco.
 * Papel e e-mail valem do banco; usuário inexistente, desativado ou com `session_version`
 * diferente do claim `ver` recebe 401. Falha do banco segue para o errorHandler (500),
 * sem apagar o cookie de quem estava logado.
 */
export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = requestToken(req);

  if (!token) {
    res.status(401).json({ message: "Token não informado." });
    return;
  }

  let claims: AccessTokenClaims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    rejectSession(res);
    return;
  }
  if (!UUID_PATTERN.test(claims.id)) {
    rejectSession(res);
    return;
  }

  let session: SessionRow | undefined;
  try {
    session = (await query<SessionRow>(
      "SELECT email, name, role, active, must_change_password, session_version FROM users WHERE id = $1",
      [claims.id]
    ))[0];
  } catch (error) {
    next(error);
    return;
  }

  if (!session || !session.active || session.session_version !== claims.sessionVersion) {
    rejectSession(res);
    return;
  }

  req.user = { id: claims.id, email: session.email, role: session.role };
  req.account = { name: session.name, mustChangePassword: session.must_change_password };

  if (session.must_change_password && !ALLOWED_WITH_PROVISIONAL_PASSWORD.has(`${req.method} ${req.path}`)) {
    res.status(403).json({ message: "Troque a senha provisória para continuar.", code: "password_change_required" });
    return;
  }
  next();
}
