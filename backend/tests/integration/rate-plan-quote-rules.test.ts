import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Plan = { id: string; version: number; festiveFrom: string | null; festiveUntil: string | null; weekendMaxNights: number | null };

test("tarifa especial: período das festas e fim de semana curto, com histórico", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const adminId = randomUUID();
  const receptionId = randomUUID();
  const categoryId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Gerente', $2, 'x', 'admin'), ($3, 'Recepção', $4, 'x', 'receptionist')`,
    [adminId, `${adminId}@example.test`, receptionId, `${receptionId}@example.test`]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 400, 240, 400)`, [categoryId, `Regras ${categoryId}`]);
  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const call = async (path: string, method = "GET", body?: unknown, userId = adminId, role = "admin") => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: role as "admin" })}` },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };
  const rates = [{ categoryId, mealPlan: "breakfast", occupancy: "couple", amount: 440 }];
  const daily = { name: `Festas ${categoryId.slice(0, 6)}`, billingMode: "daily", minimumNights: 1, active: true, rates,
    festiveFrom: "2026-12-20", festiveUntil: "2027-01-05", weekendMaxNights: 3 };

  try {
    // Só a gerência cadastra; período pela metade ou invertido é recusado.
    assert.equal((await call("/rate-plans", "POST", daily, receptionId, "receptionist")).status, 403);
    assert.equal((await call("/rate-plans", "POST", { ...daily, festiveUntil: null })).status, 400);
    assert.equal((await call("/rate-plans", "POST", { ...daily, festiveUntil: "2026-12-01" })).status, 400);
    assert.equal((await call("/rate-plans", "POST", { ...daily, weekendMaxNights: 0 })).status, 400);

    const created = await call("/rate-plans", "POST", daily);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const plan = created.body as Plan;
    assert.deepEqual([plan.festiveFrom, plan.festiveUntil, plan.weekendMaxNights], ["2026-12-20", "2027-01-05", 3]);
    const listed = ((await call("/rate-plans")).body as Plan[]).find((item) => item.id === plan.id);
    assert.equal(listed?.weekendMaxNights, 3);

    // Tirar o fim de semana entra no histórico.
    const updated = await call(`/rate-plans/${plan.id}`, "PUT", { ...daily, weekendMaxNights: null, version: plan.version });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal((updated.body as Plan).weekendMaxNights, null);
    const audit = await pool.query<{ details: { changes: Record<string, { before: unknown; after: unknown }> } }>(
      `SELECT details FROM audit_events WHERE target_id = $1 AND action = 'rate_plan_changed' ORDER BY occurred_at DESC LIMIT 1`, [plan.id]);
    assert.deepEqual(audit.rows[0].details.changes.weekendMaxNights, { before: 3, after: null });

    // Pacote não guarda regra de cotação.
    const pack = await call("/rate-plans", "POST", { ...daily, name: `Pacote ${categoryId.slice(0, 6)}`, billingMode: "package",
      validFrom: "2027-02-12", validUntil: "2027-02-17" });
    assert.equal(pack.status, 201, JSON.stringify(pack.body));
    assert.deepEqual([(pack.body as Plan).festiveFrom, (pack.body as Plan).weekendMaxNights], [null, null]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
