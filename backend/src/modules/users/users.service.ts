import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import type { UserRole } from "../../types/auth.js";
import { HttpError } from "../../utils/http-error.js";
import { recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";
import { inactiveDuplicateError } from "../deactivation/deactivation.service.js";

const BCRYPT_COST = 12;

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  must_change_password: boolean;
  deactivated_at: Date | null;
  last_login_at: Date | null;
  created_at: Date;
}

const PUBLIC_COLUMNS = "id, name, email, role, active, must_change_password, deactivated_at, last_login_at, created_at";

/** Nunca devolve hash de senha. */
function toPublicUser(row: UserRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    mustChangePassword: row.must_change_password,
    deactivatedAt: row.deactivated_at?.toISOString() ?? null,
    lastLoginAt: row.last_login_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString()
  };
}

export type PublicUser = ReturnType<typeof toPublicUser>;

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Trava os Administradores ativos e depois o alvo, sempre nessa ordem, para que dois
 * Administradores não se rebaixem um ao outro ao mesmo tempo.
 */
async function lockForChange(client: PoolClient, id: string) {
  const admins = await client.query<{ id: string }>(
    "SELECT id FROM users WHERE role = 'platform_admin' AND active ORDER BY id FOR UPDATE"
  );
  const target = await client.query<UserRow>(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`, [id]);
  if (target.rowCount === 0) throw new HttpError(404, "Usuário não encontrado.");
  return { activeAdmins: admins.rowCount ?? 0, user: target.rows[0] };
}

const LAST_ADMIN_MESSAGE = "O portal precisa de pelo menos um Administrador ativo.";

export async function listUsers(): Promise<PublicUser[]> {
  const result = await pool.query<UserRow>(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY active DESC, LOWER(name), LOWER(email)`);
  return result.rows.map(toPublicUser);
}

export async function createUser(
  actor: AuditActor,
  input: { name: string; email: string; role: UserRole; password: string }
): Promise<PublicUser> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  return inTransaction(async (client) => {
    // Serializa cadastros: a checagem do e-mail sem diferenciar caixa não corre com outra igual.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('users_create'))");
    const duplicate = await client.query<{ id: string; active: boolean }>(
      "SELECT id, active FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [input.email]
    );
    if (duplicate.rows[0] && !duplicate.rows[0].active) {
      throw inactiveDuplicateError(duplicate.rows[0].id, "Já existe um usuário desativado com esse e-mail. Reative a conta.");
    }
    if (duplicate.rows[0]) throw new HttpError(409, "Já existe um usuário com esse e-mail.");

    const created = await client.query<UserRow>(
      `INSERT INTO users (id, name, email, password_hash, role, must_change_password)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING ${PUBLIC_COLUMNS}`,
      [randomUUID(), input.name, input.email, passwordHash, input.role]
    );
    const user = created.rows[0];
    await recordAudit(client, actor, {
      action: "user_created",
      target: { type: "user", id: user.id },
      details: { name: user.name, email: user.email, role: user.role }
    });
    return toPublicUser(user);
  });
}

export async function updateUser(
  actor: AuditActor,
  id: string,
  input: { name?: string; role?: UserRole }
): Promise<PublicUser> {
  return inTransaction(async (client) => {
    const { activeAdmins, user } = await lockForChange(client, id);
    const name = input.name ?? user.name;
    const role = input.role ?? user.role;
    const demotesAdmin = user.role === "platform_admin" && role !== "platform_admin" && user.active;
    if (demotesAdmin && activeAdmins <= 1) throw new HttpError(409, LAST_ADMIN_MESSAGE);
    if (name === user.name && role === user.role) return toPublicUser(user);

    const updated = await client.query<UserRow>(
      `UPDATE users SET name = $2, role = $3 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
      [id, name, role]
    );
    await recordAudit(client, actor, {
      action: "user_updated",
      target: { type: "user", id },
      details: {
        ...(name !== user.name ? { name: { before: user.name, after: name } } : {}),
        ...(role !== user.role ? { role: { before: user.role, after: role } } : {})
      }
    });
    return toPublicUser(updated.rows[0]);
  });
}

export async function deactivateUser(actor: AuditActor, id: string): Promise<PublicUser> {
  if (actor.userId === id) throw new HttpError(409, "Você não pode desativar a própria conta.");
  return inTransaction(async (client) => {
    const { activeAdmins, user } = await lockForChange(client, id);
    if (!user.active) return toPublicUser(user);
    if (user.role === "platform_admin" && activeAdmins <= 1) throw new HttpError(409, LAST_ADMIN_MESSAGE);

    const updated = await client.query<UserRow>(
      `UPDATE users
       SET active = FALSE, deactivated_at = now(), deactivated_by = $2, session_version = session_version + 1
       WHERE id = $1
       RETURNING ${PUBLIC_COLUMNS}`,
      [id, actor.userId]
    );
    await recordAudit(client, actor, { action: "user_deactivated", target: { type: "user", id }, details: { email: user.email } });
    return toPublicUser(updated.rows[0]);
  });
}

export async function reactivateUser(actor: AuditActor, id: string): Promise<PublicUser> {
  return inTransaction(async (client) => {
    const { user } = await lockForChange(client, id);
    if (user.active) return toPublicUser(user);

    const updated = await client.query<UserRow>(
      `UPDATE users SET active = TRUE, deactivated_at = NULL, deactivated_by = NULL
       WHERE id = $1
       RETURNING ${PUBLIC_COLUMNS}`,
      [id]
    );
    await recordAudit(client, actor, { action: "user_reactivated", target: { type: "user", id }, details: { email: user.email } });
    return toPublicUser(updated.rows[0]);
  });
}

/** Senha provisória: obriga a troca no próximo login e derruba as sessões abertas. */
export async function resetUserPassword(actor: AuditActor, id: string, password: string): Promise<PublicUser> {
  if (actor.userId === id) {
    throw new HttpError(409, "Para trocar a própria senha, use Trocar senha.", { code: "own_password" });
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  return inTransaction(async (client) => {
    const { user } = await lockForChange(client, id);
    const updated = await client.query<UserRow>(
      `UPDATE users
       SET password_hash = $2, must_change_password = TRUE, session_version = session_version + 1
       WHERE id = $1
       RETURNING ${PUBLIC_COLUMNS}`,
      [id, passwordHash]
    );
    await recordAudit(client, actor, { action: "user_password_reset", target: { type: "user", id }, details: { email: user.email } });
    return toPublicUser(updated.rows[0]);
  });
}

/**
 * Troca da própria senha. Devolve a nova `session_version`, para o cookie novo
 * sair já com ela; as outras sessões abertas caem.
 */
export async function changeOwnPassword(
  actor: AuditActor & { userId: string },
  currentPassword: string,
  newPassword: string
): Promise<{ sessionVersion: number }> {
  const current = await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [actor.userId]);
  const row = current.rows[0];
  if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    throw new HttpError(400, "A senha atual não confere.", { code: "wrong_current_password" });
  }
  if (await bcrypt.compare(newPassword, row.password_hash)) {
    throw new HttpError(400, "A nova senha precisa ser diferente da atual.", { code: "same_password" });
  }
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  return inTransaction(async (client) => {
    // Só grava se ninguém trocou o hash entre a conferência e agora.
    const updated = await client.query<{ session_version: number }>(
      `UPDATE users
       SET password_hash = $2, must_change_password = FALSE, session_version = session_version + 1
       WHERE id = $1 AND password_hash = $3
       RETURNING session_version`,
      [actor.userId, passwordHash, row.password_hash]
    );
    if (updated.rowCount === 0) throw new HttpError(409, "A senha foi alterada em outra sessão. Entre de novo.");
    await recordAudit(client, actor, { action: "password_changed", target: { type: "user", id: actor.userId } });
    return { sessionVersion: updated.rows[0].session_version };
  });
}
