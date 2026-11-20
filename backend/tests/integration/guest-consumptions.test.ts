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
    const email = `consumo-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Consumo ${role}`, email, role]);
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

function api(path: string, role: Role = "admin", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${users[role].token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

type Item = { id: string; name: string; unitPrice: number; active: boolean };

test("itens de consumo: iniciais, só o Gerente escreve, preço no histórico", async () => {
  const items = await (await api("/consumption-items", "receptionist")).json() as Item[];
  assert.deepEqual(
    items.map((item) => [item.name, item.unitPrice]),
    [["Água mineral 500 ml", 5], ["Coca-Cola 600 ml", 10], ["Coca-Cola lata 350 ml", 7]]
  );
  const can = items.find((item) => item.name === "Coca-Cola lata 350 ml")!;

  assert.equal((await api(`/consumption-items/${can.id}`, "receptionist", "PUT", { name: can.name, unitPrice: 1 })).status, 403);
  assert.equal((await api("/consumption-items", "receptionist", "POST", { name: "Suco", unitPrice: 8 })).status, 403);
  assert.equal((await api(`/consumption-items/${can.id}/deactivate`, "receptionist", "POST")).status, 403);

  const updated = await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 8 });
  assert.equal(updated.status, 200);
  const audit = await pool.query<{ actor_user_id: string; details: Record<string, unknown> }>(
    "SELECT actor_user_id, details FROM audit_events WHERE action = 'consumption_item_changed' AND target_id = $1", [can.id]
  );
  assert.equal(audit.rows[0].actor_user_id, users.admin.id);
  assert.deepEqual(audit.rows[0].details, { name: "Coca-Cola lata 350 ml", changes: { unitPrice: { before: 7, after: 8 } } });
  assert.equal((await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 7 })).status, 200);

  assert.equal((await api("/consumption-items", "platform_admin", "POST", { name: "coca-cola 600 ML", unitPrice: 9 })).status, 409, "nome repetido");
  assert.equal((await api("/consumption-items", "admin", "POST", { name: "Suco", unitPrice: 0 })).status, 400);
  const juice = await api("/consumption-items", "admin", "POST", { name: "Suco de laranja 300 ml", unitPrice: 8.5 });
  assert.equal(juice.status, 201);
  const juiceItem = await juice.json() as Item;

  // Desativar tira da lista da recepção; o Gerente ainda vê com includeInactive.
  assert.equal((await api(`/consumption-items/${juiceItem.id}/deactivate`, "admin", "POST")).status, 200);
  const deskList = await (await api("/consumption-items?includeInactive=true", "receptionist")).json() as Item[];
  assert.ok(!deskList.some((item) => item.id === juiceItem.id), "recepção não vê desativado");
  const managerList = await (await api("/consumption-items?includeInactive=true", "admin")).json() as Item[];
  assert.ok(managerList.some((item) => item.id === juiceItem.id && !item.active));
  const duplicate = await api("/consumption-items", "admin", "POST", { name: "SUCO DE LARANJA 300 ml", unitPrice: 9 });
  assert.equal(duplicate.status, 409);
  assert.deepEqual((await duplicate.json() as { details: unknown }).details, { code: "inactive_duplicate", id: juiceItem.id });

  // Água desativada não volta numa nova subida.
  const water = items.find((item) => item.name === "Água mineral 500 ml")!;
  assert.equal((await api(`/consumption-items/${water.id}/deactivate`, "admin", "POST")).status, 200);
  await initializeDatabase();
  const afterBoot = await pool.query<{ active: boolean }>("SELECT active FROM consumption_items WHERE LOWER(name) = LOWER('Água mineral 500 ml')");
  assert.deepEqual(afterBoot.rows.map((row) => row.active), [false]);
  assert.equal((await api(`/consumption-items/${water.id}/reactivate`, "admin", "POST")).status, 200);
});
