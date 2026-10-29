import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { hotelCivilDateToUtc } from "../../src/utils/reservation.js";

export type TestUser = { id: string; email: string; role: "admin" | "receptionist" };

export interface StayInput {
  room: string;
  checkIn: string;
  checkOut: string;
  total: number;
  status?: string;
  paid?: number;
  discount?: number;
}

/** Hotel de teste da Gestão: Luxo com 2 quartos (a1, a2), Simples com 1 (b1), um cliente e a API no ar. */
export async function startManagementFixture() {
  await initializeDatabase();
  const found = await pool.query<TestUser>("SELECT id, email, role FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1");
  const admin = found.rows[0];
  assert.ok(admin);
  const receptionist: TestUser = { id: randomUUID(), email: `recepcao-${randomUUID()}@example.test`, role: "receptionist" };
  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção teste', $2, 'test-only', 'receptionist')`,
    [receptionist.id, receptionist.email]
  );

  const categories = { a: randomUUID(), b: randomUUID() };
  const rooms = { a1: randomUUID(), a2: randomUUID(), b1: randomUUID() };
  await pool.query(
    `INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, 'Luxo teste', 300, 300, 300), ($2, 'Simples teste', 200, 200, 200)`,
    [categories.a, categories.b]
  );
  await pool.query(
    `INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
     VALUES ($1, 8101, 'Luxo', 2, 300, 'Disponível', $4), ($2, 8102, 'Luxo', 2, 300, 'Disponível', $4), ($3, 8201, 'Simples', 2, 200, 'Disponível', $5)`,
    [rooms.a1, rooms.a2, rooms.b1, categories.a, categories.b]
  );
  const clientId = randomUUID();
  await pool.query(
    `INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Cliente gestão', NULL, 'gestao@example.test', '00000000000')`,
    [clientId]
  );

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}`;

  const request = (path: string, user?: TestUser, init: RequestInit = {}) =>
    fetch(`${endpoint}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(user ? { Authorization: `Bearer ${signAccessToken(user)}` } : {})
      }
    });

  const insertStay = async (params: StayInput) => {
    const id = randomUUID();
    const checkIn = hotelCivilDateToUtc(params.checkIn, 14);
    const checkOut = hotelCivilDateToUtc(params.checkOut, params.checkIn === params.checkOut ? 18 : 12);
    assert.ok(checkIn && checkOut);
    await pool.query(
      `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price, discount_amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, params.room, clientId, checkIn.toISOString(), checkOut.toISOString(), params.status ?? "Confirmada", params.total, params.discount ?? 0]
    );
    if (params.paid) {
      await pool.query(
        `INSERT INTO reservation_payments (id, reservation_id, stage, method, amount, idempotency_key, entry_type)
         VALUES ($1, $2, 'Confirmacao', 'Pix', $3, $4, 'payment')`,
        [randomUUID(), id, params.paid, randomUUID()]
      );
    }
    return id;
  };

  const close = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  };

  return { admin, receptionist, categories, rooms, request, insertStay, close };
}
