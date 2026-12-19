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
  const email = `cpf-recepcao-${id}@example.test`;
  await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'CPF Recepção', $2, 'test-only', 'receptionist')", [id, email]);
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

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200, path);
  return await response.json() as T;
}

test("a recepção vê o CPF inteiro do titular e do acompanhante e busca por parte dele", async () => {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  // CPF único por execução, para a busca parcial achar só este hóspede.
  const cpf = String(20000000000 + Math.floor(Math.random() * 7e10));
  const companionCpf = "52998224725";
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `CPF ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)",
    [roomId, 70000 + Math.floor(Math.random() * 9000), categoryId]);
  await pool.query("INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Hóspede CPF Inteiro', $2, $3, '51999990000')",
    [clientId, cpf, `cpf-${clientId}@example.test`]);
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() + interval '10 day', now() + interval '12 day', 'Confirmada', 200)`,
    [reservationId, roomId, clientId]
  );
  await pool.query("INSERT INTO reservation_guests (id, reservation_id, name, age, birth_date, cpf) VALUES ($1, $2, 'Ana Acompanhante', 30, '1996-01-01', $3)",
    [randomUUID(), reservationId, companionCpf]);

  const detail = await get<{ cpf: string }>(`/client/${clientId}`);
  assert.equal(detail.cpf, cpf);

  const list = await get<{ items: Array<{ id: string; cpf: string }> }>(`/client?search=${cpf.slice(0, 7)}&page=1&pageSize=20`);
  assert.deepEqual(list.items.map((item) => [item.id, item.cpf]), [[clientId, cpf]], "busca por parte do CPF");

  const reservation = await get<{ client: { cpf: string }; guests: Array<{ cpf: string }> }>(`/reservations/${reservationId}`);
  assert.equal(reservation.client.cpf, cpf);
  assert.deepEqual(reservation.guests.map((guest) => guest.cpf), [companionCpf]);
});
