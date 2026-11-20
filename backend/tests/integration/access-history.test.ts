import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcryptjs";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";

let server: Server;
let endpoint: string;

test.before(async () => {
  await initializeDatabase();
  const app = createApp();
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  endpoint = `http://127.0.0.1:${address.port}/api`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

async function createUser(role = "receptionist") {
  const id = randomUUID();
  const email = `historico-${id}@example.test`;
  const password = `senha-${randomUUID()}`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Histórico', $2, $3, $4)",
    [id, email, await bcrypt.hash(password, 4), role]
  );
  return { id, email, password };
}

const login = (email: string, password: string) => fetch(`${endpoint}/User/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Teste/1.0" },
  body: JSON.stringify({ email, password })
});

test("senha errada e login certo ficam no histórico, sem senha nem token", async () => {
  const user = await createUser();
  const unknownEmail = `ninguem-${randomUUID()}@example.test`;

  assert.equal((await login(user.email, "senha-errada-123")).status, 401);
  assert.equal((await login(unknownEmail, "qualquer-coisa")).status, 401);
  const ok = await login(user.email, user.password);
  assert.equal(ok.status, 200);
  const token = decodeURIComponent((ok.headers.get("set-cookie") ?? "").split(";")[0].split("=")[1] ?? "");

  const events = await pool.query<{ action: string; actor_user_id: string | null; actor_email: string; ip: string; user_agent: string; details: Record<string, unknown>; row: string }>(
    `SELECT action, actor_user_id, actor_email, ip, user_agent, details, row_to_json(audit_events)::text AS row
     FROM audit_events WHERE actor_email IN ($1, $2) ORDER BY occurred_at, action`,
    [user.email, unknownEmail]
  );
  const byAction = (action: string, email: string) => events.rows.find((event) => event.action === action && event.actor_email === email);

  const wrong = byAction("login_failed", user.email);
  assert.ok(wrong, "falha de login do usuário existente");
  assert.equal(wrong.actor_user_id, user.id);
  assert.deepEqual(wrong.details, { reason: "wrong_password" });
  assert.ok(wrong.ip, "com IP");
  assert.match(wrong.user_agent, /Teste\/1\.0/);

  const unknown = byAction("login_failed", unknownEmail);
  assert.ok(unknown, "e-mail inexistente fica com o e-mail digitado");
  assert.equal(unknown.actor_user_id, null);
  assert.deepEqual(unknown.details, { reason: "unknown_email" });

  assert.ok(byAction("login_succeeded", user.email), "login certo");
  for (const event of events.rows) {
    assert.ok(!event.row.includes(user.password), "sem senha");
    assert.ok(!event.row.includes("senha-errada-123"), "sem a senha digitada");
    assert.ok(!event.row.includes("$2"), "sem hash");
    assert.ok(token.length > 0 && !event.row.includes(token), "sem token");
  }

  const lastLogin = await pool.query<{ last_login_at: Date | null }>("SELECT last_login_at FROM users WHERE id = $1", [user.id]);
  assert.ok(lastLogin.rows[0]?.last_login_at, "último acesso atualizado");
});

test("usuário desativado: falha registrada como desativado", async () => {
  const user = await createUser();
  await pool.query("UPDATE users SET active = FALSE WHERE id = $1", [user.id]);
  assert.equal((await login(user.email, user.password)).status, 401);
  const event = await pool.query<{ details: Record<string, unknown> }>(
    "SELECT details FROM audit_events WHERE actor_user_id = $1 AND action = 'login_failed'",
    [user.id]
  );
  assert.deepEqual(event.rows[0]?.details, { reason: "inactive" });
});

test("uma falha ao gravar o histórico não impede o login", async () => {
  const user = await createUser();
  await pool.query(`
    CREATE OR REPLACE FUNCTION audit_events_fail() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'falha simulada do histórico'; END $$ LANGUAGE plpgsql;
    CREATE TRIGGER audit_events_fail BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_fail();
  `);
  try {
    assert.equal((await login(user.email, user.password)).status, 200);
    assert.equal((await login(user.email, "senha-errada-123")).status, 401);
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS audit_events_fail ON audit_events; DROP FUNCTION IF EXISTS audit_events_fail();");
  }
});
