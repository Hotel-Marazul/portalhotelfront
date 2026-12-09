import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type ReservationBody = { id: string; notes: string; version: number; totalPrice: number; status: string };

test("observações da reserva: criação, leitura, edição em qualquer status e histórico", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const userId = randomUUID();
  const categoryId = randomUUID();
  const roomId = randomUUID();
  const clientId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role)
    VALUES ($1, 'Recepção Teste', $2, 'fixture', 'receptionist')`, [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Hóspede Observação', '(48) 99999-0000', '')`, [clientId]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)`,
    [categoryId, `Observação ${categoryId}`]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
    VALUES ($1, 4242, 'Teste', 2, 100, 'Disponível', $2)`, [roomId, categoryId]);

  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}`
  };
  const request = async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() as ReservationBody };
  };
  const booking = { clientId, roomId, guests: [] };

  try {
    const key = randomUUID();
    const created = await request("/reservations", "POST", {
      ...booking, checkInDate: "2039-01-10", checkOutDate: "2039-01-12", idempotencyKey: key,
      notes: "  Pediu berço no quarto  "
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.notes, "Pediu berço no quarto");

    // A mesma chave com outro texto é outra reserva: 409, como nos demais campos.
    const replay = await request("/reservations", "POST", {
      ...booking, checkInDate: "2039-01-10", checkOutDate: "2039-01-12", idempotencyKey: key, notes: "Outro texto"
    });
    assert.equal(replay.status, 409);

    const plain = await request("/reservations", "POST", {
      ...booking, checkInDate: "2039-02-10", checkOutDate: "2039-02-12", idempotencyKey: randomUUID()
    });
    assert.equal(plain.status, 201);
    assert.equal(plain.body.notes, "");

    const partial = await request("/reservations", "POST", {
      clientId, roomId, checkInDate: "2039-03-10", checkOutDate: "2039-03-12", deferDetails: true,
      idempotencyKey: randomUUID(), notes: "Chega depois das 22h"
    });
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    assert.equal(partial.body.notes, "Chega depois das 22h");

    const tooLong = await request("/reservations", "POST", {
      ...booking, checkInDate: "2039-04-10", checkOutDate: "2039-04-12", idempotencyKey: randomUUID(), notes: "x".repeat(1001)
    });
    assert.equal(tooLong.status, 400);

    const read = await request(`/reservations/${created.body.id}`);
    assert.equal(read.body.notes, "Pediu berço no quarto");

    // Concluída: datas e preço travados, mas a observação ainda pode ser escrita.
    await pool.query(`UPDATE reservations SET status = 'Concluída' WHERE id = $1`, [created.body.id]);
    const edited = await request(`/reservations/${created.body.id}/notes`, "PATCH", { notes: "Berço devolvido no check-out" });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.notes, "Berço devolvido no check-out");
    assert.equal(edited.body.version, read.body.version);
    assert.equal(edited.body.totalPrice, read.body.totalPrice);

    // Mesmo texto não grava outro evento.
    assert.equal((await request(`/reservations/${created.body.id}/notes`, "PATCH", { notes: "Berço devolvido no check-out" })).status, 200);
    const events = (await pool.query<{ action: string; actor_id: string; previous_state: { notes: string }; next_state: { notes: string } }>(
      `SELECT action, actor_id, previous_state, next_state FROM reservation_events
       WHERE reservation_id = $1 AND action = 'notes_updated'`, [created.body.id]
    )).rows;
    assert.equal(events.length, 1);
    assert.equal(events[0].actor_id, userId);
    assert.deepEqual([events[0].previous_state.notes, events[0].next_state.notes], ["Pediu berço no quarto", "Berço devolvido no check-out"]);

    const cleared = await request(`/reservations/${created.body.id}/notes`, "PATCH", { notes: "" });
    assert.equal(cleared.body.notes, "");
    assert.equal((await request(`/reservations/${randomUUID()}/notes`, "PATCH", { notes: "x" })).status, 404);
    assert.equal((await request(`/reservations/${created.body.id}/notes`, "PATCH", { notes: "x".repeat(1001) })).status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
