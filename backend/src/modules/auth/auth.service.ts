import bcrypt from "bcryptjs";
import { query } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { signAccessToken } from "../../utils/jwt.js";
import type { UserRole } from "../../types/auth.js";
import { recordLoginAttempt } from "../audit/audit.service.js";
import type { LoginFailureReason } from "../audit/audit.types.js";

// Hash de uma senha aleatória descartada. Com e-mail inexistente o login compara
// contra ele, para o tempo de resposta não revelar quais e-mails existem.
const DUMMY_PASSWORD_HASH = "$2a$12$Z0pkdpCi.t.ZZdG.fpztm.Gt3ZRepUxJ6qZLAtkYLQ8i6oSfws07C";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  active: boolean;
  session_version: number;
}

export async function login(email: string, password: string, origin: { ip: string | null; userAgent: string | null }) {
  const users = await query<UserRow>(
    `
      SELECT id, email, password_hash, role, active, session_version
      FROM users
      WHERE LOWER(email) = LOWER($1)
      LIMIT 1
    `,
    [email]
  );

  const user = users[0];
  const validPassword = await bcrypt.compare(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
  // Desativado recebe a mesma resposta de senha errada: não revela que a conta existe.
  if (!user || !validPassword || !user.active) {
    const reason: LoginFailureReason = !user ? "unknown_email" : !validPassword ? "wrong_password" : "inactive";
    await recordLoginAttempt(
      { userId: user?.id ?? null, email: user?.email ?? email, ...origin },
      { action: "login_failed", target: user ? { type: "user", id: user.id } : null, details: { reason } }
    );
    throw new HttpError(401, "Credenciais inválidas.");
  }

  await recordLoginAttempt(
    { userId: user.id, email: user.email, ...origin },
    { action: "login_succeeded", target: { type: "user", id: user.id } }
  );

  const token = signAccessToken({
    id: user.id,
    email: user.email,
    role: user.role
  }, user.session_version);

  return {
    flag: true,
    message: "Login realizado com sucesso.",
    token
  };
}
