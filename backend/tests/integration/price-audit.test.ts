import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

let server: Server;
let api: (path: string, method?: string, body?: unknown) => Promise<Response>;
let managerId: string;
const categoryIds: string[] = [];

test.before(async () => {
  await initializeDatabase();
  const manager = (await pool.query<{ id: string; email: string }>("SELECT id, email FROM users WHERE role = 'admin' AND active ORDER BY created_at LIMIT 1")).rows[0];
  assert.ok(manager);
  managerId = manager.id;
  const token = signAccessToken({ id: manager.id, email: manager.email, role: "admin" });
  const app = createApp();
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  api = (path, method = "GET", body) => fetch(`http://127.0.0.1:${address.port}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.query("DELETE FROM categories WHERE id = ANY($1::uuid[])", [categoryIds]);
  await pool.query("DELETE FROM audit_events WHERE actor_user_id = $1", [managerId]);
  await pool.end();
});

const auditFor = async (targetId: string) => (await pool.query<{ action: string; actor_user_id: string; details: { name?: string; label?: string; changes: Record<string, { before: unknown; after: unknown }> } }>(
  "SELECT action, actor_user_id, details FROM audit_events WHERE target_id = $1 ORDER BY occurred_at", [targetId]
)).rows;

async function failingAudit<T>(work: () => Promise<T>): Promise<T> {
  await pool.query(`
    CREATE OR REPLACE FUNCTION audit_events_fail() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'falha simulada do histórico'; END $$ LANGUAGE plpgsql;
    CREATE TRIGGER audit_events_fail BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_fail();
  `);
  try {
    return await work();
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS audit_events_fail ON audit_events; DROP FUNCTION IF EXISTS audit_events_fail();");
  }
}

test("diária da categoria: criação e mudança com antes e depois", async () => {
  const name = `Auditoria ${randomUUID().slice(0, 8)}`;
  const created = await api("/Categories/create", "POST", { name, couplePrice: 300, singlePrice: 250 });
  assert.equal(created.status, 201);
  const category = await created.json() as { id: string };
  categoryIds.push(category.id);

  let events = await auditFor(category.id);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, "category_price_changed");
  assert.equal(events[0].actor_user_id, managerId);
  assert.deepEqual(events[0].details.changes.couplePrice, { before: null, after: 300 });

  assert.equal((await api(`/Categories/update/${category.id}`, "PUT", { name, couplePrice: 320, singlePrice: 250 })).status, 200);
  events = await auditFor(category.id);
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].details, { name, changes: { couplePrice: { before: 300, after: 320 } } });

  // Só o nome mudou: nenhum registro de preço.
  assert.equal((await api(`/Categories/update/${category.id}`, "PUT", { name: `${name} B`, couplePrice: 320, singlePrice: 250 })).status, 200);
  assert.equal((await auditFor(category.id)).length, 2);

  // Falha ao gravar o histórico desfaz a mudança de diária.
  const failed = await failingAudit(() => api(`/Categories/update/${category.id}`, "PUT", { name: `${name} B`, couplePrice: 999, singlePrice: 250 }));
  assert.equal(failed.status, 500);
  const price = await pool.query<{ couple_price: string }>("SELECT couple_price::text FROM categories WHERE id = $1", [category.id]);
  assert.equal(Number(price.rows[0].couple_price), 320);

  // E a criação também.
  const failedCreate = await failingAudit(() => api("/Categories/create", "POST", { name: `${name} C`, couplePrice: 200 }));
  assert.equal(failedCreate.status, 500);
  assert.equal((await pool.query("SELECT 1 FROM categories WHERE name = $1", [`${name} C`])).rowCount, 0);
});

test("regra de preço por hóspede", async () => {
  const name = `Regra auditoria ${randomUUID().slice(0, 8)}`;
  const body = { name, description: "", minAge: 110, maxAge: 111, price: 40, billingBasis: "per_daily" };
  const created = await api("/pricing-rules", "POST", body);
  assert.equal(created.status, 201);
  const rule = await created.json() as { id: string };
  try {
    assert.equal((await api(`/pricing-rules/${rule.id}`, "PUT", { ...body, price: 55 })).status, 200);
    const events = await auditFor(rule.id);
    assert.equal(events.length, 2);
    assert.deepEqual(events[1].details, { label: name, changes: { price: { before: 40, after: 55 } } });
  } finally {
    await pool.query("DELETE FROM pricing_rules WHERE id = $1", [rule.id]);
  }
});

test("plano tarifário: cada valor com categoria, alimentação e ocupação", async () => {
  const categoryName = `Plano ${randomUUID().slice(0, 8)}`;
  const category = await (await api("/Categories/create", "POST", { name: categoryName, couplePrice: 300 })).json() as { id: string };
  categoryIds.push(category.id);
  const plan = {
    name: `Réveillon ${randomUUID().slice(0, 6)}`, billingMode: "package", validFrom: "2027-12-29", validUntil: "2028-01-02",
    minimumNights: 4, active: true,
    rates: [{ categoryId: category.id, mealPlan: "breakfast", occupancy: "couple", amount: 4000 }]
  };
  const created = await api("/rate-plans", "POST", plan);
  assert.equal(created.status, 201);
  const saved = await created.json() as { id: string; version: number };
  try {
    const updated = await api(`/rate-plans/${saved.id}`, "PUT", {
      ...plan, version: saved.version, rates: [{ ...plan.rates[0], amount: 4200 }]
    });
    assert.equal(updated.status, 200);
    const events = await auditFor(saved.id);
    assert.equal(events.length, 2);
    assert.equal(events[0].action, "rate_plan_changed");
    assert.deepEqual(events[1].details.changes, {
      [`amount:${categoryName} · café · casal`]: { before: 4000, after: 4200 }
    });
  } finally {
    await pool.query("DELETE FROM rate_plan_prices WHERE plan_id = $1", [saved.id]);
    await pool.query("DELETE FROM rate_plans WHERE id = $1", [saved.id]);
  }
});
