import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Detail = {
  id: string; roomId: string; clientId: string; totalPrice: number; notes: string; bookingGroupId: string | null;
  group: { id: string; totalPrice: number; balanceDue: number; reservations: Array<{ id: string; roomLabel: string; totalPrice: number }> } | null;
};
type GroupBody = { bookingGroupId: string; reservations: Detail[]; idempotent?: boolean; message?: string };

test("grupo de quartos: cria todos ou nenhum, liga no mesmo grupo e repete sem duplicar", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const userId = randomUUID();
  const categoryId = randomUUID();
  const roomA = randomUUID();
  const roomB = randomUUID();
  const roomC = randomUUID();
  const clientId = randomUUID();
  const otherClientId = randomUUID();
  const ruleId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção', $2, 'fixture', 'receptionist')`,
    [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Maria Grupo', '(48) 99999-0000', ''), ($2, 'Outra Pessoa', '(48) 98888-0000', '')`,
    [clientId, otherClientId]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 400, 300, 400)`,
    [categoryId, `Grupo ${categoryId}`]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
    VALUES ($1, 5104, 'Teste', 4, 400, 'Disponível', $4), ($2, 5106, 'Teste', 4, 400, 'Disponível', $4), ($3, 5108, 'Teste', 4, 400, 'Disponível', $4)`,
    [roomA, roomB, roomC, categoryId]);
  await pool.query(`INSERT INTO pricing_rules (id, name, description, min_age, max_age, price) VALUES ($1, $2, 'Criança', 3, 11, 80)`,
    [ruleId, `Grupo criança ${ruleId}`]);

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
  const count = async () => Number((await pool.query(`SELECT COUNT(*) FROM reservations WHERE client_id = $1`, [clientId])).rows[0].count);
  const shared = { clientId, checkInDate: "2039-12-30", checkOutDate: "2040-01-04", notes: "Família da Maria" };
  // 104: casal com diária total de 900. 106: casal e uma criança pela tarifa cadastrada (400 + 80).
  const rooms = [
    { roomId: roomA, mealPlan: "breakfast", guests: [{ name: "", age: 40 }], dailyRateOverride: 900, priceOverrideReason: "Valor da folha" },
    { roomId: roomB, mealPlan: "breakfast", guests: [{ name: "", age: 38 }, { name: "", age: 7, pricingRuleId: ruleId }] }
  ];

  try {
    assert.equal((await call("/reservations/group", "POST", { ...shared, rooms: [rooms[0]], idempotencyKey: randomUUID() })).status, 400);
    assert.equal((await call("/reservations/group", "POST", { ...shared, rooms: [rooms[0], rooms[0]], idempotencyKey: randomUUID() })).status, 400);

    const key = randomUUID();
    const created = await call("/reservations/group", "POST", { ...shared, rooms, idempotencyKey: key });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const group = created.body as GroupBody;
    assert.equal(group.reservations.length, 2);
    assert.deepEqual(group.reservations.map((item) => item.roomId), [roomA, roomB]);
    assert.ok(group.reservations.every((item) => item.bookingGroupId === group.bookingGroupId && item.clientId === clientId));
    assert.ok(group.reservations.every((item) => item.notes === "Família da Maria"));
    assert.deepEqual(group.reservations.map((item) => item.totalPrice), [900 * 5, (400 + 80) * 5]);

    const detail = (await call(`/reservations/${group.reservations[1].id}`)).body as Detail;
    assert.equal(detail.group?.id, group.bookingGroupId);
    assert.deepEqual(detail.group?.reservations.map((item) => item.roomLabel), ["5104", "5106"]);
    assert.equal(detail.group?.totalPrice, 4500 + 2400);
    assert.equal(detail.group?.balanceDue, 4500 + 2400);

    // Quarto cancelado continua listado, mas sai do total e do saldo do grupo.
    const first = group.reservations[0] as Detail & { version: number };
    const cancelled = await call(`/reservations/${first.id}/cancel`, "POST", { version: first.version, reason: "Hóspede desistiu de um quarto" });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    const afterCancel = (await call(`/reservations/${group.reservations[1].id}`)).body as Detail;
    assert.equal(afterCancel.group?.reservations.length, 2);
    assert.equal(afterCancel.group?.totalPrice, 2400);
    assert.equal(afterCancel.group?.balanceDue, 2400);

    // Reserva sozinha não tem grupo.
    const single = await call("/reservations", "POST", {
      clientId: otherClientId, roomId: roomC, checkInDate: "2039-11-01", checkOutDate: "2039-11-03", guests: [], idempotencyKey: randomUUID()
    });
    assert.equal(single.status, 201);
    assert.equal((single.body as Detail).group, null);
    assert.equal((single.body as Detail).bookingGroupId, null);

    // Repetir o pedido devolve as mesmas reservas; com outro conteúdo, 409.
    const replay = await call("/reservations/group", "POST", { ...shared, rooms, idempotencyKey: key });
    assert.equal(replay.status, 200);
    assert.deepEqual((replay.body as GroupBody).reservations.map((item) => item.id), group.reservations.map((item) => item.id));
    assert.equal((await call("/reservations/group", "POST", { ...shared, notes: "Outro", rooms, idempotencyKey: key })).status, 409);
    assert.equal(await count(), 2);

    // Outra pessoa pega o 108 nas mesmas datas: o grupo 104+108 não grava nada e diz qual quarto.
    assert.equal((await call("/reservations", "POST", {
      clientId: otherClientId, roomId: roomC, checkInDate: "2040-02-01", checkOutDate: "2040-02-05", guests: [], idempotencyKey: randomUUID()
    })).status, 201);
    const blocked = await call("/reservations/group", "POST", {
      clientId, checkInDate: "2040-02-02", checkOutDate: "2040-02-04", idempotencyKey: randomUUID(),
      rooms: [{ ...rooms[1], roomId: roomA }, { ...rooms[1], roomId: roomC }]
    });
    assert.equal(blocked.status, 409);
    assert.match((blocked.body as GroupBody).message ?? "", /^Quarto 5108:/);
    assert.equal(await count(), 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
