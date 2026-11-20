import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "platform_admin" | "admin" | "receptionist";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["platform_admin", "admin", "receptionist"] as Role[]) {
    const id = randomUUID();
    const email = `financeiro-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Financeiro ${role}`, email, role]);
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

function api(path: string, role: Role = "platform_admin", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${users[role].token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("temporadas: só o Administrador, sem sobreposição e com histórico", async () => {
  for (const role of ["admin", "receptionist"] as Role[]) {
    assert.equal((await api("/seasons", role)).status, 403, `${role} não lista`);
    assert.equal((await api("/seasons", role, "POST", { name: "X", startsOn: "2030-12-01", endsOn: "2031-03-01" })).status, 403);
  }

  const created = await api("/seasons", "platform_admin", "POST", { name: "Verão 2030/31", startsOn: "2030-12-01", endsOn: "2031-03-01" });
  assert.equal(created.status, 201);
  const summer = await created.json() as { id: string; startsOn: string; endsOn: string };
  assert.deepEqual([summer.startsOn, summer.endsOn], ["2030-12-01", "2031-03-01"]);

  const overlapping = await api("/seasons", "platform_admin", "POST", { name: "Carnaval 2031", startsOn: "2031-02-15", endsOn: "2031-04-01" });
  assert.equal(overlapping.status, 409);
  assert.match((await overlapping.json() as { message: string }).message, /Verão 2030\/31/);

  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "Outono 2031", startsOn: "2031-03-01", endsOn: "2031-05-01" })).status, 201, "encostada");
  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "verão 2030/31", startsOn: "2032-12-01", endsOn: "2033-03-01" })).status, 409, "nome repetido");
  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "Invertida", startsOn: "2034-03-01", endsOn: "2034-02-01" })).status, 400);

  // Duas gravações ao mesmo tempo no mesmo período: só uma fica.
  const [a, b] = await Promise.all([
    api("/seasons", "platform_admin", "POST", { name: "Inverno A", startsOn: "2035-06-01", endsOn: "2035-08-01" }),
    api("/seasons", "platform_admin", "POST", { name: "Inverno B", startsOn: "2035-07-01", endsOn: "2035-09-01" })
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);

  const edited = await api(`/seasons/${summer.id}`, "platform_admin", "PATCH", { name: "Verão 2030/31", startsOn: "2030-12-15", endsOn: "2031-03-01" });
  assert.equal(edited.status, 200);
  const audit = await pool.query<{ action: string; actor_user_id: string; details: Record<string, unknown> }>(
    "SELECT action, actor_user_id, details FROM audit_events WHERE target_type = 'season' AND target_id = $1 ORDER BY occurred_at", [summer.id]
  );
  assert.deepEqual(audit.rows.map((row) => row.action), ["season_created", "season_updated"]);
  assert.equal(audit.rows[0].actor_user_id, users.platform_admin.id);
  assert.deepEqual(audit.rows[1].details, { name: "Verão 2030/31", changes: { startsOn: { before: "2030-12-01", after: "2030-12-15" } } });

  const list = await (await api("/seasons")).json() as { seasons: Array<{ name: string }>; defaultSeasonId: string | null };
  assert.ok(list.seasons.some((season) => season.name === "Outono 2031"));
});
