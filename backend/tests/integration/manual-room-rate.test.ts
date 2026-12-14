import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Pricing = { priceSource: string; dailyRate: number | null; additionalDailyTotal: number; totalPrice: number; ratePlan?: { id: string } };
type Body = { id: string; version: number; totalPrice: number; pricing: Pricing; message?: string };

test("diária manual é o total do quarto, com e sem tarifa especial, e se mantém na edição", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const adminId = randomUUID();
  const categoryId = randomUUID();
  const roomId = randomUUID();
  const clientId = randomUUID();
  const ruleId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Gerente Teste', $2, 'fixture', 'admin')`,
    [adminId, `${adminId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Família Folha', '(48) 99999-0000', '')`, [clientId]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 400, 400, 400)`,
    [categoryId, `Folha ${categoryId}`]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
    VALUES ($1, 4444, 'Teste', 4, 400, 'Disponível', $2)`, [roomId, categoryId]);
  await pool.query(`INSERT INTO pricing_rules (id, name, description, min_age, max_age, price) VALUES ($1, $2, 'Criança', 3, 11, 80)`,
    [ruleId, `Folha criança ${ruleId}`]);

  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${signAccessToken({ id: adminId, email: `${adminId}@example.test`, role: "admin" })}`
  };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() as Body };
  };
  // 2 adultos e 2 crianças (4 e 8 anos).
  const family = [{ name: "", age: 35 }, { name: "", age: 4, pricingRuleId: ruleId }, { name: "", age: 8, pricingRuleId: ruleId }];
  const reason = "Valor da folha de Natal";

  try {
    const daily = await call("/rate-plans", "POST", {
      name: `Natal ${randomUUID().slice(0, 8)}`, billingMode: "daily", minimumNights: 1,
      rates: [{ categoryId, mealPlan: "breakfast", occupancy: "couple", amount: 600 }]
    });
    assert.equal(daily.status, 201, JSON.stringify(daily.body));
    const packagePlan = await call("/rate-plans", "POST", {
      name: `Réveillon ${randomUUID().slice(0, 8)}`, billingMode: "package", validFrom: "2039-12-29", validUntil: "2040-01-02",
      rates: [{ categoryId, mealPlan: "breakfast", occupancy: "couple", amount: 3000 }]
    });
    assert.equal(packagePlan.status, 201, JSON.stringify(packagePlan.body));
    const dailyPlan = { ratePlanId: daily.body.id, ratePlanVersion: daily.body.version };

    // Sem valor manual, a tarifa especial soma as crianças: (600 + 2 × 80) × 3.
    const quote = await call("/reservations/quote", "POST", {
      clientId, roomId, checkInDate: "2039-12-20", checkOutDate: "2039-12-23", guests: family, ...dailyPlan
    });
    assert.equal(quote.status, 200, JSON.stringify(quote.body));
    assert.equal((quote.body as unknown as { pricing: Pricing }).pricing.totalPrice, (600 + 160) * 3);
    const lines = (quote.body as unknown as { additionalGuests: Array<{ amount: number; basis: string }> }).additionalGuests;
    assert.deepEqual(lines.map((line) => [line.amount, line.basis]), [[80, "per_daily"], [80, "per_daily"]]);

    // Diária manual já é o total do quarto: sem linha por criança.
    const manualQuote = await call("/reservations/quote", "POST", {
      clientId, roomId, checkInDate: "2039-12-20", checkOutDate: "2039-12-23", guests: family, ...dailyPlan,
      dailyRateOverride: 900, priceOverrideReason: "Folha do hotel"
    });
    assert.equal(manualQuote.status, 200, JSON.stringify(manualQuote.body));
    assert.deepEqual((manualQuote.body as unknown as { additionalGuests: unknown[] }).additionalGuests, []);

    // Sem motivo, recusa.
    const noReason = await call("/reservations", "POST", {
      clientId, roomId, checkInDate: "2039-12-20", checkOutDate: "2039-12-23", guests: family, ...dailyPlan,
      dailyRateOverride: 900, idempotencyKey: randomUUID()
    });
    assert.equal(noReason.status, 400);

    const created = await call("/reservations", "POST", {
      clientId, roomId, checkInDate: "2039-12-20", checkOutDate: "2039-12-23", guests: family, ...dailyPlan,
      dailyRateOverride: 900, priceOverrideReason: reason, idempotencyKey: randomUUID()
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.totalPrice, 2700);
    assert.equal(created.body.pricing.priceSource, "manual");
    assert.equal(created.body.pricing.additionalDailyTotal, 0);

    // Edição das datas sem reenviar o valor: o total da folha continua por noite.
    const edited = await call(`/reservations/${created.body.id}`, "PUT", {
      clientId, roomId, checkInDate: "2039-12-20", checkOutDate: "2039-12-24", guests: family, ...dailyPlan,
      version: created.body.version
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.totalPrice, 3600);

    // Sem tarifa especial: casal e uma criança, 600 de diária total por 2 noites.
    const plain = await call("/reservations", "POST", {
      clientId, roomId, checkInDate: "2039-11-10", checkOutDate: "2039-11-12",
      guests: family.slice(0, 2),
      dailyRateOverride: 600, priceOverrideReason: reason, idempotencyKey: randomUUID()
    });
    assert.equal(plain.status, 201, JSON.stringify(plain.body));
    assert.equal(plain.body.totalPrice, 1200);

    // Pacote: o valor manual é o total do pacote para o grupo.
    const pack = await call("/reservations", "POST", {
      clientId, roomId, checkInDate: "2039-12-29", checkOutDate: "2040-01-02", guests: family,
      ratePlanId: packagePlan.body.id, ratePlanVersion: packagePlan.body.version,
      dailyRateOverride: 5000, priceOverrideReason: reason, idempotencyKey: randomUUID()
    });
    assert.equal(pack.status, 201, JSON.stringify(pack.body));
    assert.equal(pack.body.totalPrice, 5000);
    assert.equal(pack.body.pricing.dailyRate, null);

    // Pacote editado sem reenviar o valor (mais uma criança) mantém o total da folha.
    const packEdited = await call(`/reservations/${pack.body.id}`, "PUT", {
      clientId, roomId, checkInDate: "2039-12-29", checkOutDate: "2040-01-02",
      guests: [...family, { name: "", age: 6, pricingRuleId: ruleId }],
      ratePlanId: packagePlan.body.id, ratePlanVersion: packagePlan.body.version, version: pack.body.version
    });
    assert.equal(packEdited.status, 200, JSON.stringify(packEdited.body));
    assert.equal(packEdited.body.totalPrice, 5000);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
