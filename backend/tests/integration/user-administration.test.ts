import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("a sessão é conferida no banco a cada requisição", async () => {
  await initializeDatabase();
  const id = randomUUID();
  const email = `sessao-${id}@example.test`;
  const password = `senha-${randomUUID()}`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Sessão', $2, $3, 'receptionist')",
    [id, email, await bcrypt.hash(password, 4)]
  );

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/api`;
  const login = (pass: string) => fetch(`${endpoint}/User/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: pass })
  });
  const me = (cookie: string) => fetch(`${endpoint}/User/me`, { headers: { Cookie: cookie } });
  const signIn = async () => {
    const response = await login(password);
    assert.equal(response.status, 200);
    return (response.headers.get("set-cookie") ?? "").split(";")[0];
  };

  try {
    const cookie = await signIn();
    const first = await me(cookie);
    assert.equal(first.status, 200);
    assert.equal((await first.json() as { role: string }).role, "receptionist");

    // Perfil trocado no banco vale já na próxima chamada, com o mesmo token.
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [id]);
    assert.equal((await (await me(cookie)).json() as { role: string }).role, "admin");
    assert.notEqual((await fetch(`${endpoint}/reservations/revenue-summary`, { headers: { Cookie: cookie } })).status, 403);

    // Versão da sessão aumentada (senha redefinida, desativação): o token antigo cai.
    await pool.query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [id]);
    const stale = await me(cookie);
    assert.equal(stale.status, 401);
    assert.match(stale.headers.get("set-cookie") ?? "", new RegExp(`^${env.AUTH_COOKIE_NAME}=;`));
    const renewed = await signIn();
    assert.equal((await me(renewed)).status, 200, "o login novo sai com a versão atual");

    // Token sem o claim ver, emitido antes desta mudança, é recusado.
    const legacy = jwt.sign({ sub: id, email, role: "admin" }, env.JWT_SECRET, { algorithm: "HS256" });
    assert.equal((await fetch(`${endpoint}/User/me`, { headers: { Authorization: `Bearer ${legacy}` } })).status, 401);

    // Desativado: a sessão aberta cai e o login responde igual a senha errada.
    await pool.query("UPDATE users SET active = false, deactivated_at = now() WHERE id = $1", [id]);
    assert.equal((await me(renewed)).status, 401);
    const blocked = await login(password);
    const wrong = await login("senha-errada");
    assert.equal(blocked.status, 401);
    assert.deepEqual(await blocked.json(), await wrong.json());

    // Sair derruba a sessão também para quem guardou uma cópia do cookie.
    await pool.query("UPDATE users SET active = true WHERE id = $1", [id]);
    const copied = await signIn();
    const other = await signIn();
    const logout = await fetch(`${endpoint}/User/logout`, { method: "POST", headers: { Cookie: copied } });
    assert.equal(logout.status, 200);
    assert.equal((await me(copied)).status, 401);
    assert.equal((await me(other)).status, 401, "as outras sessões da conta também caem");
    // Sair de novo com o token já derrubado não aumenta a versão outra vez.
    const before = await pool.query<{ session_version: number }>("SELECT session_version FROM users WHERE id = $1", [id]);
    assert.equal((await fetch(`${endpoint}/User/logout`, { method: "POST", headers: { Cookie: copied } })).status, 200);
    const after = await pool.query<{ session_version: number }>("SELECT session_version FROM users WHERE id = $1", [id]);
    assert.equal(after.rows[0].session_version, before.rows[0].session_version);
    assert.equal((await fetch(`${endpoint}/User/logout`, { method: "POST" })).status, 200, "sem cookie também responde");
    // Quem usa a API com Bearer também derruba a sessão ao sair.
    const bearerToken = decodeURIComponent((await signIn()).split("=")[1]);
    assert.equal((await fetch(`${endpoint}/User/me`, { headers: { Authorization: `Bearer ${bearerToken}` } })).status, 200);
    assert.equal((await fetch(`${endpoint}/User/logout`, { method: "POST", headers: { Authorization: `Bearer ${bearerToken}` } })).status, 200);
    assert.equal((await fetch(`${endpoint}/User/me`, { headers: { Authorization: `Bearer ${bearerToken}` } })).status, 401);
    // Bearer inválido junto com cookie válido: a sessão do cookie também cai.
    const mixed = await signIn();
    const mixedLogout = await fetch(`${endpoint}/User/logout`, { method: "POST", headers: { Authorization: "Bearer invalido", Cookie: mixed } });
    assert.equal(mixedLogout.status, 200);
    assert.equal((await me(mixed)).status, 401);

    // Usuário que não existe mais.
    const alive = await signIn();
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
    assert.equal((await me(alive)).status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
  }
});

type Role = "platform_admin" | "admin" | "receptionist";

async function withServer(work: (api: (path: string, token: string, method?: string, body?: unknown) => Promise<Response>) => Promise<void>) {
  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/api`;
  try {
    await work((path, token, method = "GET", body) => fetch(`${endpoint}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    }));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const created: string[] = [];
async function fixtureUser(role: Role, password = `senha-${randomUUID()}`) {
  const id = randomUUID();
  const email = `adm-${id}@example.test`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Fixture', $2, $3, $4)",
    [id, email, await bcrypt.hash(password, 4), role]
  );
  created.push(id);
  return { id, email, password, role, token: signAccessToken({ id, email, role }) };
}

/** Deixa só os Administradores pedidos como ativos e devolve como restaurar os outros. */
async function onlyTheseAdmins(ids: string[]) {
  const others = await pool.query<{ id: string }>(
    "UPDATE users SET role = 'admin' WHERE role = 'platform_admin' AND NOT (id = ANY($1::uuid[])) RETURNING id",
    [ids]
  );
  return () => pool.query("UPDATE users SET role = 'platform_admin' WHERE id = ANY($1::uuid[])", [others.rows.map((row) => row.id)]);
}

test("o Administrador cadastra, altera, desativa e reativa usuários", async () => {
  const owner = await fixtureUser("platform_admin");
  const manager = await fixtureUser("admin");
  const desk = await fixtureUser("receptionist");

  await withServer(async (api) => {
    for (const actor of [manager, desk]) {
      assert.equal((await api("/users", actor.token)).status, 403, `${actor.role} não lista usuários`);
      assert.equal((await api("/users", actor.token, "POST", {})).status, 403, `${actor.role} não cria usuários`);
    }

    const list = await api("/users", owner.token);
    assert.equal(list.status, 200);
    const listed = await list.json() as Array<Record<string, unknown>>;
    assert.ok(listed.some((user) => user.id === desk.id && user.role === "receptionist" && user.active === true));
    assert.ok(listed.every((user) => !("passwordHash" in user) && !("password_hash" in user)), "sem hash");

    const email = `Nova-${randomUUID()}@Example.test`;
    const createdResponse = await api("/users", owner.token, "POST", { name: "Nova Recepção", email, role: "receptionist", password: "provisoria-123" });
    assert.equal(createdResponse.status, 201);
    const newUser = await createdResponse.json() as { id: string; mustChangePassword: boolean; role: string };
    created.push(newUser.id);
    assert.equal(newUser.role, "receptionist");
    assert.equal(newUser.mustChangePassword, true);
    assert.equal(JSON.stringify(newUser).includes("provisoria-123"), false);

    assert.equal((await api("/users", owner.token, "POST", { name: "Curta", email: `c-${randomUUID()}@example.test`, role: "receptionist", password: "curta" })).status, 400);
    assert.equal((await api("/users", owner.token, "POST", { name: "Velho", email: "x@example.test", role: "manager", password: "provisoria-123" })).status, 400, "manager não é perfil");

    const repeated = await api("/users", owner.token, "POST", { name: "Repetida", email: email.toLowerCase(), role: "admin", password: "provisoria-123" });
    assert.equal(repeated.status, 409, "e-mail repetido com outra caixa");

    const renamed = await api(`/users/${newUser.id}`, owner.token, "PATCH", { name: "Recepção Noite", role: "admin" });
    assert.equal(renamed.status, 200);
    assert.deepEqual(
      ((await pool.query("SELECT details FROM audit_events WHERE action = 'user_updated' AND target_id = $1", [newUser.id])).rows[0] as { details: unknown }).details,
      { name: { before: "Nova Recepção", after: "Recepção Noite" }, role: { before: "receptionist", after: "admin" } }
    );

    // Desativar derruba a sessão aberta e o e-mail passa a dar inactive_duplicate.
    assert.equal((await api("/User/me", desk.token)).status, 200);
    assert.equal((await api(`/users/${desk.id}/deactivate`, owner.token, "POST")).status, 200);
    assert.equal((await api("/User/me", desk.token)).status, 401, "sessão aberta cai");
    const duplicate = await api("/users", owner.token, "POST", { name: "De novo", email: desk.email.toUpperCase(), role: "receptionist", password: "provisoria-123" });
    assert.equal(duplicate.status, 409);
    assert.deepEqual((await duplicate.json() as { details: unknown }).details, { code: "inactive_duplicate", id: desk.id });

    // Reativar: entra com a senha que tinha.
    assert.equal((await api(`/users/${desk.id}/reactivate`, owner.token, "POST")).status, 200);
    const relogin = await fetch(new URL("/api/User/login", (await api("/User/me", owner.token)).url), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: desk.email, password: desk.password })
    });
    assert.equal(relogin.status, 200, "volta a entrar com a mesma senha");

    const actions = (await pool.query<{ action: string }>(
      "SELECT action FROM audit_events WHERE actor_user_id = $1 ORDER BY occurred_at", [owner.id]
    )).rows.map((row) => row.action);
    for (const action of ["user_created", "user_updated", "user_deactivated", "user_reactivated"]) {
      assert.ok(actions.includes(action), `histórico tem ${action}`);
    }
  });
});

test("o perfil trocado vale na próxima chamada", async () => {
  const owner = await fixtureUser("platform_admin");
  const manager = await fixtureUser("admin");
  await withServer(async (api) => {
    assert.notEqual((await api("/management/metrics", manager.token)).status, 403);
    assert.equal((await api(`/users/${manager.id}`, owner.token, "PATCH", { role: "receptionist" })).status, 200);
    assert.equal((await api("/management/metrics", manager.token)).status, 403, "gerente rebaixado perde a Gestão");
  });
});

test("o portal nunca fica sem Administrador", async () => {
  const owner = await fixtureUser("platform_admin");
  const restore = await onlyTheseAdmins([owner.id]);
  try {
    await withServer(async (api) => {
      const self = await api(`/users/${owner.id}`, owner.token, "PATCH", { role: "admin" });
      assert.equal(self.status, 409, "último Administrador não se rebaixa");
      assert.equal((await pool.query("SELECT role FROM users WHERE id = $1", [owner.id])).rows[0].role, "platform_admin");

      assert.equal((await api(`/users/${owner.id}/deactivate`, owner.token, "POST")).status, 409, "não desativa a si mesmo");
      assert.equal((await pool.query("SELECT active FROM users WHERE id = $1", [owner.id])).rows[0].active, true);

      const partner = await fixtureUser("platform_admin");
      assert.equal((await api(`/users/${partner.id}`, owner.token, "PATCH", { role: "admin" })).status, 200, "com dois, um rebaixa o outro");

      // Dois Administradores se rebaixando ao mesmo tempo: só um consegue.
      const second = await fixtureUser("platform_admin");
      await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [owner.id]);
      await pool.query("UPDATE users SET role = 'platform_admin' WHERE id = $1", [partner.id]);
      const [a, b] = await Promise.all([
        api(`/users/${partner.id}`, second.token, "PATCH", { role: "admin" }),
        api(`/users/${second.id}`, partner.token, "PATCH", { role: "admin" })
      ]);
      // O perdedor recebe 409 se esperou a trava, ou 403 se chegou depois e já foi rebaixado.
      const statuses = [a.status, b.status].sort();
      assert.equal(statuses[0], 200);
      assert.ok([403, 409].includes(statuses[1]), `perdedor respondeu ${statuses[1]}`);
      const remaining = await pool.query("SELECT 1 FROM users WHERE role = 'platform_admin' AND active AND id = ANY($1::uuid[])", [[partner.id, second.id]]);
      assert.equal(remaining.rowCount, 1);
      await pool.query("UPDATE users SET role = 'platform_admin' WHERE id = $1", [owner.id]);
    });
  } finally {
    await restore();
  }
});

test("se o histórico falha, a mudança de perfil é desfeita", async () => {
  const owner = await fixtureUser("platform_admin");
  const desk = await fixtureUser("receptionist");
  await pool.query(`
    CREATE OR REPLACE FUNCTION audit_events_fail() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'falha simulada do histórico'; END $$ LANGUAGE plpgsql;
    CREATE TRIGGER audit_events_fail BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_fail();
  `);
  try {
    await withServer(async (api) => {
      const response = await api(`/users/${desk.id}`, owner.token, "PATCH", { role: "admin" });
      assert.equal(response.status, 500);
    });
    assert.equal((await pool.query("SELECT role FROM users WHERE id = $1", [desk.id])).rows[0].role, "receptionist");
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS audit_events_fail ON audit_events; DROP FUNCTION IF EXISTS audit_events_fail();");
  }
});

test("senha provisória: só troca de senha até a pessoa escolher uma nova", async () => {
  const owner = await fixtureUser("platform_admin");
  await withServer(async (api) => {
    const base = new URL((await api("/User/me", owner.token)).url).origin + "/api";
    const login = (email: string, password: string) => fetch(`${base}/User/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password })
    });
    const withCookie = (path: string, cookie: string, method = "GET", body?: unknown) => fetch(`${base}${path}`, {
      method, headers: { Cookie: cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const cookieOf = (response: Response) => (response.headers.get("set-cookie") ?? "").split(";")[0];

    const email = `provisoria-${randomUUID()}@example.test`;
    const createdUser = await (await api("/users", owner.token, "POST", { name: "Ana Recepção", email, role: "receptionist", password: "provisoria-123" })).json() as { id: string };
    created.push(createdUser.id);

    const first = await login(email, "provisoria-123");
    assert.equal(first.status, 200);
    const provisional = cookieOf(first);

    const blocked = await withCookie("/reservations", provisional);
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json() as { code: string }).code, "password_change_required");
    const me = await (await withCookie("/User/me", provisional)).json() as { name: string; mustChangePassword: boolean };
    assert.deepEqual([me.name, me.mustChangePassword], ["Ana Recepção", true]);

    assert.equal((await withCookie("/account/password", provisional, "POST", { currentPassword: "errada-errada", newPassword: "nova-senha-segura" })).status, 400, "senha atual errada");
    assert.equal((await withCookie("/account/password", provisional, "POST", { currentPassword: "provisoria-123", newPassword: "provisoria-123" })).status, 400, "igual à atual");
    assert.equal((await withCookie("/account/password", provisional, "POST", { currentPassword: "provisoria-123", newPassword: "curta" })).status, 400, "curta");

    const changed = await withCookie("/account/password", provisional, "POST", { currentPassword: "provisoria-123", newPassword: "nova-senha-segura" });
    assert.equal(changed.status, 200);
    const renewed = cookieOf(changed);
    assert.equal((await withCookie("/reservations", provisional)).status, 401, "o cookie da senha provisória cai");
    assert.equal((await withCookie("/reservations", renewed)).status, 200, "o cookie novo usa o portal");
    assert.equal((await login(email, "provisoria-123")).status, 401, "a provisória deixa de funcionar");
    assert.equal((await login(email, "nova-senha-segura")).status, 200);

    // Redefinição pelo Administrador derruba a sessão aberta e volta a exigir a troca.
    assert.equal((await api(`/users/${createdUser.id}/reset-password`, owner.token, "POST", { password: "outra-provisoria" })).status, 200);
    assert.equal((await withCookie("/reservations", renewed)).status, 401, "redefinição encerra a sessão");
    const again = await login(email, "outra-provisoria");
    assert.equal((await withCookie("/reservations", cookieOf(again))).status, 403);

    assert.equal((await api(`/users/${owner.id}/reset-password`, owner.token, "POST", { password: "minha-provisoria" })).status, 409, "a própria senha vai pela troca");

    const actions = (await pool.query<{ action: string }>(
      "SELECT action FROM audit_events WHERE target_id = $1", [createdUser.id]
    )).rows.map((row) => row.action);
    assert.ok(actions.includes("password_changed"));
    assert.ok(actions.includes("user_password_reset"));
  });
});

test.after(async () => {
  await pool.query("DELETE FROM audit_events WHERE actor_user_id = ANY($1::uuid[])", [created]);
  await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [created]);
  await pool.end();
});
