import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { INITIAL_CHECK_IN_RULES } from "../../src/db/hotel-settings-schema.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "admin" | "receptionist" | "platform_admin";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["admin", "receptionist", "platform_admin"] as Role[]) {
    const id = randomUUID();
    const email = `regras-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Regras ${role}`, email, role]);
    users[role] = { id, token: signAccessToken({ id, email, role }) };
  }
  const app = createApp();
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}/api`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

function api(role: Role, method = "GET", body?: unknown) {
  return fetch(`${base}/hotel-rules`, {
    method,
    headers: { Authorization: `Bearer ${users[role].token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("regras do hotel: começam com as três iniciais e todos os perfis leem", async () => {
  for (const role of ["receptionist", "admin", "platform_admin"] as Role[]) {
    const response = await api(role);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { rules: INITIAL_CHECK_IN_RULES });
  }
});

test("regras do hotel: só gerente e administrador editam, com auditoria e validação", async () => {
  assert.equal((await api("receptionist", "PUT", { rules: ["Silêncio depois das 22h."] })).status, 403);

  const next = [...INITIAL_CHECK_IN_RULES, "  Silêncio depois das 22h.  "];
  const saved = await api("admin", "PUT", { rules: next });
  assert.equal(saved.status, 200);
  const expected = [...INITIAL_CHECK_IN_RULES, "Silêncio depois das 22h."];
  assert.deepEqual(await saved.json(), { rules: expected });
  assert.deepEqual(await (await api("receptionist")).json(), { rules: expected });

  const audit = (await pool.query<{ details: { before: string[]; after: string[] }; actor_user_id: string; target_type: string | null }>(
    "SELECT details, actor_user_id, target_type FROM audit_events WHERE action = 'hotel_rules_changed' ORDER BY occurred_at DESC LIMIT 1"
  )).rows[0];
  assert.equal(audit.actor_user_id, users.admin.id);
  assert.deepEqual(audit.details, { before: INITIAL_CHECK_IN_RULES, after: expected });

  // Gravar a mesma lista não gera registro novo.
  const before = (await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE action = 'hotel_rules_changed'")).rows[0].n;
  assert.equal((await api("platform_admin", "PUT", { rules: expected })).status, 200);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE action = 'hotel_rules_changed'")).rows[0].n, before);

  for (const rules of [[], ["ab"], ["x".repeat(301)], Array.from({ length: 31 }, (_, i) => `Regra número ${i}`)]) {
    assert.equal((await api("admin", "PUT", { rules })).status, 400, JSON.stringify(rules).slice(0, 40));
  }
  assert.equal((await api("admin", "PUT", { rules: expected, extra: true })).status, 400);
});
