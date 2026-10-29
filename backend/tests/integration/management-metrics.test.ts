import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { formatHotelDate, hotelCivilDateToUtc } from "../../src/utils/reservation.js";
import { addCivilDays, daysInMonth, monthStart, shiftMonth } from "../../src/modules/management/management-metrics.js";

type TestUser = { id: string; email: string; role: "admin" | "receptionist" };

let server: Server;
let endpoint = "";
let admin: TestUser;
let receptionist: TestUser;
let clientId = "";
const rooms = { a1: randomUUID(), a2: randomUUID(), b1: randomUUID() };
const categories = { a: randomUUID(), b: randomUUID() };

const currentMonth = formatHotelDate(new Date()).slice(0, 7);
const month = shiftMonth(currentMonth, -1);
const previous = shiftMonth(currentMonth, -2);
const lastYear = shiftMonth(month, -12);

function request(path: string, user?: TestUser, init: RequestInit = {}) {
  return fetch(`${endpoint}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(user ? { Authorization: `Bearer ${signAccessToken(user)}` } : {})
    }
  });
}

async function insertStay(params: { room: string; checkIn: string; checkOut: string; total: number; status?: string; paid?: number }) {
  const id = randomUUID();
  const checkIn = hotelCivilDateToUtc(params.checkIn, 14);
  const checkOut = hotelCivilDateToUtc(params.checkOut, params.checkIn === params.checkOut ? 18 : 12);
  assert.ok(checkIn && checkOut);
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, params.room, clientId, checkIn.toISOString(), checkOut.toISOString(), params.status ?? "Confirmada", params.total]
  );
  if (params.paid) {
    await pool.query(
      `INSERT INTO reservation_payments (id, reservation_id, stage, method, amount, idempotency_key, entry_type)
       VALUES ($1, $2, 'Confirmacao', 'Pix', $3, $4, 'payment')`,
      [randomUUID(), id, params.paid, randomUUID()]
    );
  }
  return id;
}

before(async () => {
  await initializeDatabase();
  const found = await pool.query<TestUser>("SELECT id, email, role FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1");
  admin = found.rows[0];
  assert.ok(admin);
  receptionist = { id: randomUUID(), email: `recepcao-${randomUUID()}@example.test`, role: "receptionist" };
  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção teste', $2, 'test-only', 'receptionist')`,
    [receptionist.id, receptionist.email]
  );

  await pool.query(
    `INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, 'Luxo teste', 300, 300, 300), ($2, 'Simples teste', 200, 200, 200)`,
    [categories.a, categories.b]
  );
  await pool.query(
    `INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
     VALUES ($1, 8101, 'Luxo', 2, 300, 'Disponível', $4), ($2, 8102, 'Luxo', 2, 300, 'Disponível', $4), ($3, 8201, 'Simples', 2, 200, 'Disponível', $5)`,
    [rooms.a1, rooms.a2, rooms.b1, categories.a, categories.b]
  );
  clientId = randomUUID();
  await pool.query(
    `INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Cliente gestão', NULL, 'gestao@example.test', '00000000000')`,
    [clientId]
  );

  // Atravessa do mês anterior para o mês: 3 noites de R$ 300, duas antes e uma dentro.
  await insertStay({ room: rooms.a1, checkIn: addCivilDays(monthStart(month), -2), checkOut: addCivilDays(monthStart(month), 1), total: 900, paid: 100 });
  await insertStay({ room: rooms.a2, checkIn: addCivilDays(monthStart(month), 3), checkOut: addCivilDays(monthStart(month), 5), total: 999, status: "Cancelada" });
  await insertStay({ room: rooms.b1, checkIn: addCivilDays(monthStart(previous), 4), checkOut: addCivilDays(monthStart(previous), 6), total: 400, status: "Concluída", paid: 400 });
  // Entrada e saída no mesmo dia: uma noite no dia da entrada.
  await insertStay({ room: rooms.a2, checkIn: addCivilDays(monthStart(month), 9), checkOut: addCivilDays(monthStart(month), 9), total: 250, status: "Concluída" });

  const app = createApp();
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  endpoint = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

test("o mês divide a receita pelas noites e deixa canceladas de fora", async () => {
  const response = await request(`/api/management/month?month=${month}`, admin);
  assert.equal(response.status, 200);
  const body = await response.json();
  const days = daysInMonth(month);

  assert.equal(body.month, month);
  assert.equal(body.isCurrent, false);
  assert.equal(body.daysElapsed, null);
  assert.equal(body.firstMonth, previous);
  assert.equal(body.days.length, days);
  assert.equal(body.kpis.rooms, 3);
  assert.equal(body.kpis.revenue, 550);
  assert.equal(body.kpis.roomNights, 2);
  assert.equal(body.kpis.realized, 550);
  assert.equal(body.kpis.booked, 0);
  assert.equal(body.kpis.averageDailyRate, 275);
  assert.equal(body.kpis.occupancy, Math.round((2 / (3 * days)) * 1000) / 10);
  assert.equal(body.kpis.toReceive, 1050);
  assert.equal(body.kpis.overdue, 1050);
  assert.equal(body.days[0].revenue, 300);
  assert.equal(body.days[0].realized, true);
  assert.equal(body.days[9].revenue, 250);
  assert.equal(body.goal, null);

  assert.deepEqual(body.previousMonth, {
    month: previous,
    revenue: 1000,
    occupancy: body.previousMonth.occupancy,
    averageDailyRate: 250,
    revpar: body.previousMonth.revpar
  });
  assert.equal(body.previousYear, null);
  assert.ok(body.days.every((day: { previousYearRevenue: number | null }) => day.previousYearRevenue === null));

  const luxo = body.categories.find((row: { id: string }) => row.id === categories.a);
  const simples = body.categories.find((row: { id: string }) => row.id === categories.b);
  assert.equal(luxo.rooms, 2);
  assert.equal(luxo.revenue, 550);
  assert.equal(luxo.averageDailyRate, 275);
  assert.equal(luxo.previousAverageDailyRate, 300);
  assert.equal(luxo.averageDailyRateChange, -25);
  assert.equal(simples.averageDailyRate, null);
  assert.equal(simples.previousAverageDailyRate, 200);
  assert.equal(simples.averageDailyRateChange, null);
});

test("comparação com o ano anterior só aparece com dado", async () => {
  await insertStay({ room: rooms.b1, checkIn: addCivilDays(monthStart(lastYear), 2), checkOut: addCivilDays(monthStart(lastYear), 4), total: 360, status: "Concluída", paid: 360 });
  const body = await (await request(`/api/management/month?month=${month}`, admin)).json();
  assert.equal(body.firstMonth, lastYear);
  assert.equal(body.previousYear.month, lastYear);
  assert.equal(body.previousYear.revenue, 360);
  assert.equal(body.days[2].previousYearRevenue, 180);
  assert.equal(body.days[0].previousYearRevenue, 0);
});

test("sem mês, vale o atual; fora do intervalo ou mal formado dá 400", async () => {
  const current = await (await request("/api/management/month", admin)).json();
  assert.equal(current.month, currentMonth);
  assert.equal(current.isCurrent, true);
  assert.equal(current.daysElapsed, Number(formatHotelDate(new Date()).slice(8, 10)));

  assert.equal((await request(`/api/management/month?month=${shiftMonth(lastYear, -1)}`, admin)).status, 400);
  assert.equal((await request(`/api/management/month?month=${shiftMonth(currentMonth, 12)}`, admin)).status, 200);
  assert.equal((await request(`/api/management/month?month=${shiftMonth(currentMonth, 13)}`, admin)).status, 400);
  assert.equal((await request("/api/management/month?month=2026-13", admin)).status, 400);
});

test("meta mensal: gravar, trocar e remover", async () => {
  const put = (amount: unknown, user: TestUser = admin) =>
    request(`/api/management/goals/${month}`, user, { method: "PUT", body: JSON.stringify({ amount }) });

  const saved = await put(105000);
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), {
    month,
    goal: { amount: 105000, daily: Math.round((105000 / daysInMonth(month)) * 100) / 100 }
  });
  assert.equal((await (await request(`/api/management/month?month=${month}`, admin)).json()).goal.amount, 105000);

  assert.equal((await (await put(90000)).json()).goal.amount, 90000);

  for (const invalid of [0, -10, "abc"]) assert.equal((await put(invalid)).status, 400);
  assert.equal((await (await request(`/api/management/month?month=${month}`, admin)).json()).goal.amount, 90000);
  assert.equal((await put(1000, receptionist)).status, 403);

  assert.deepEqual(await (await put(null)).json(), { month, goal: null });
  assert.equal((await (await request(`/api/management/month?month=${month}`, admin)).json()).goal, null);
});

test("já reservado: 35 dias a partir de hoje", async () => {
  const today = formatHotelDate(new Date());
  await insertStay({ room: rooms.a1, checkIn: today, checkOut: addCivilDays(today, 2), total: 600 });
  await insertStay({ room: rooms.b1, checkIn: addCivilDays(today, 1), checkOut: addCivilDays(today, 2), total: 200 });

  const response = await request("/api/management/booked-ahead", admin);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.from, today);
  assert.equal(body.days.length, 35);
  assert.equal(body.days[0].date, today);
  assert.deepEqual(body.days.slice(0, 3).map((day: { occupancy: number }) => day.occupancy), [33.3, 66.7, 0]);
  assert.deepEqual(body.days.slice(0, 3).map((day: { band: number }) => day.band), [0, 2, 0]);
  assert.equal(body.average, Math.round((3 / (3 * 35)) * 1000) / 10);
  assert.equal((await request("/api/management/booked-ahead", receptionist)).status, 403);
});

test("gestão é só do gerente", async () => {
  assert.equal((await request("/api/management/month")).status, 401);
  const denied = await request("/api/management/month", receptionist);
  assert.equal(denied.status, 403);
  assert.doesNotMatch(await denied.text(), /receita|revenue/i);
});
