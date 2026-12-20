import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

let server: Server;
let base: string;
let token: string;

test.before(async () => {
  await initializeDatabase();
  const id = randomUUID();
  const email = `concluida-${id}@example.test`;
  await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção Concluída', $2, 'test-only', 'receptionist')", [id, email]);
  token = signAccessToken({ id, email, role: "receptionist" });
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

async function put(id: string, body: Record<string, unknown>) {
  const response = await fetch(`${base}/reservations/${id}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return { status: response.status, body: await response.json() as Record<string, any> };
}

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function fixture() {
  const categoryId = randomUUID(), clientId = randomUUID();
  const rooms = [randomUUID(), randomUUID(), randomUUID()];
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Concluída ${categoryId.slice(0, 6)}`]);
  for (const roomId of rooms) {
    await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)",
      [roomId, 60000 + Math.floor(Math.random() * 30000), categoryId]);
  }
  await pool.query("INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Hóspede Concluído', NULL, $2, '51999990000')",
    [clientId, `concluida-${clientId}@example.test`]);
  const insert = async (roomId: string, status: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
       VALUES ($1, $2, $3, $4::date + time '14:00', $5::date + time '12:00', $6, 300)`,
      [id, roomId, clientId, day(-5), day(-2), status]
    );
    return id;
  };
  return { clientId, rooms, insert };
}

async function snapshot(id: string) {
  const row = (await pool.query<{ room_id: string; status: string; total_price: string; version: number; price_override_reason: string | null }>(
    "SELECT room_id, status, total_price::text, version, price_override_reason FROM reservations WHERE id = $1", [id]
  )).rows[0];
  const events = (await pool.query<{ action: string; reason: string | null }>(
    "SELECT action, reason FROM reservation_events WHERE reservation_id = $1 ORDER BY created_at, id", [id]
  )).rows;
  return { ...row, events };
}

test("reserva concluída: troca de quarto e de valor com motivo, sem mudar o status nem enviar extrato", async () => {
  const { clientId, rooms: [roomA, roomB, roomC], insert } = await fixture();
  const reservationId = await insert(roomA, "Concluída");
  await insert(roomC, "Concluída"); // outro hóspede ocupou o C nas mesmas datas
  const body = { roomId: roomB, clientId, checkInDate: day(-5), checkOutDate: day(-2), version: 1 };

  const withoutReason = await put(reservationId, body);
  assert.equal(withoutReason.status, 400);
  assert.equal(withoutReason.body.details?.code, "CONCLUDED_EDIT_REASON_REQUIRED");
  assert.equal((await snapshot(reservationId)).room_id, roomA, "sem motivo nada muda");

  const occupied = await put(reservationId, { ...body, roomId: roomC, editReason: "Hóspede estava no C" });
  assert.equal(occupied.status, 409, "quarto ocupado nas mesmas datas");

  const moved = await put(reservationId, { ...body, editReason: "Hóspede ficou no quarto B, erro na criação." });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.status, "Concluída");
  assert.equal(moved.body.roomId, roomB);
  assert.equal(moved.body.audit?.reason, "Hóspede ficou no quarto B, erro na criação.", "a última alteração mostra o motivo");
  let saved = await snapshot(reservationId);
  assert.equal(saved.status, "Concluída");
  assert.equal(saved.room_id, roomB);
  assert.equal(saved.events.at(-1)?.action, "updated");
  assert.equal(saved.events.at(-1)?.reason, "Hóspede ficou no quarto B, erro na criação.");

  const repriced = await put(reservationId, {
    ...body, version: saved.version, dailyRateOverride: 150, priceOverrideReason: "Valor da folha do hotel",
    editReason: "Cobrança corrigida depois da saída."
  });
  assert.equal(repriced.status, 200, JSON.stringify(repriced.body));
  saved = await snapshot(reservationId);
  assert.equal(saved.status, "Concluída");
  assert.equal(Number(saved.total_price), 450);
  assert.equal(saved.price_override_reason, "Valor da folha do hotel", "o motivo da edição não troca o motivo do preço");
  assert.equal(saved.events.at(-1)?.reason, "Cobrança corrigida depois da saída.");
  assert.ok(!saved.events.some((event) => event.action === "statement_whatsapp_sent"), "editar não envia extrato");
});

test("reserva cancelada continua sem edição", async () => {
  const { clientId, rooms: [roomA, roomB], insert } = await fixture();
  const reservationId = await insert(roomA, "Cancelada");
  const response = await put(reservationId, {
    roomId: roomB, clientId, checkInDate: day(-5), checkOutDate: day(-2), version: 1, editReason: "Tentativa de editar cancelada"
  });
  assert.equal(response.status, 409);
});
