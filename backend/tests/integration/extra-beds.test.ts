import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { findAvailableRooms } from "../../src/modules/rooms/availability.service.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("colchão extra: até 2 pessoas acima da capacidade, cobradas como adicional; IA continua na capacidade", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const userId = randomUUID();
  const categoryId = randomUUID();
  const roomId = randomUUID();
  const clientId = randomUUID();
  const ruleId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role)
    VALUES ($1, 'Recepção Teste', $2, 'fixture', 'receptionist')`, [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Família Colchão', '(48) 99999-0000', '')`, [clientId]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)`,
    [categoryId, `Colchão ${categoryId}`]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
    VALUES ($1, 4343, 'Teste', 4, 100, 'Disponível', $2)`, [roomId, categoryId]);
  await pool.query(`INSERT INTO pricing_rules (id, name, description, min_age, max_age, price) VALUES ($1, $2, 'Adulto', 12, 120, 50)`,
    [ruleId, `Colchão adulto ${ruleId}`]);

  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}`
  };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };
  const companions = (count: number) => Array.from({ length: count }, (_, index) => ({
    name: "", age: 30, pricingRuleId: index === 0 ? null : ruleId
  }));
  const roomIds = (rooms: unknown) => (rooms as Array<{ id: string }>).map((room) => room.id);
  const dates = "checkIn=2039-05-10&checkOut=2039-05-12";

  try {
    // Disponibilidade: estrita por padrão; com extraBeds=1 aceita até capacidade + 2.
    assert.ok(!roomIds((await call(`/rooms/availability?${dates}&guestCount=5`)).body).includes(roomId));
    assert.ok(roomIds((await call(`/rooms/availability?${dates}&guestCount=6&extraBeds=1`)).body).includes(roomId));
    assert.ok(!roomIds((await call(`/rooms/availability?${dates}&guestCount=7&extraBeds=1`)).body).includes(roomId));

    // A consulta da IA do WhatsApp não usa colchão.
    const forAgents = await findAvailableRooms(new Date("2039-05-10T03:00:00Z"), new Date("2039-05-12T03:00:00Z"), 5);
    assert.ok(!forAgents.some((room) => room.id === roomId));

    const booking = { clientId, roomId, checkInDate: "2039-05-10", checkOutDate: "2039-05-12" };
    const seven = await call("/reservations", "POST", { ...booking, guests: companions(6), idempotencyKey: randomUUID() });
    assert.equal(seven.status, 400);
    assert.match((seven.body as { message: string }).message, /mais 2 em colchão extra/);

    // 5 pessoas: casal (100) + 3 adicionais (50) por 2 noites.
    const five = await call("/reservations", "POST", { ...booking, guests: companions(4), idempotencyKey: randomUUID() });
    assert.equal(five.status, 201, JSON.stringify(five.body));
    assert.equal((five.body as { totalPrice: number }).totalPrice, 2 * (100 + 3 * 50));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
