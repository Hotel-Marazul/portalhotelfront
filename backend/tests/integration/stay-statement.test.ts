import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { loadStatementData } from "../../src/modules/stay-statement/statement.service.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "admin" | "receptionist";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["admin", "receptionist"] as Role[]) {
    const id = randomUUID();
    const email = `extrato-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Extrato ${role}`, email, role]);
    users[role] = { id, token: signAccessToken({ id, email, role }) };
  }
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

function api(path: string, role: Role | null = "receptionist", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(role ? { Authorization: `Bearer ${users[role].token}` } : {}),
      "Content-Type": "application/json"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

let roomNumber = 7000;

/** Reserva com titular de CPF completo e um acompanhante menor com CPF. */
async function reservationFixture(status: string, total = 500) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Luxo ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 3, 100, 'Disponível', $3)",
    [roomId, roomNumber++, categoryId]);
  await pool.query(
    "INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164) VALUES ($1, 'Mariana Exemplo Souza', $2, $3, '(51) 99999-0000', NULL)",
    [clientId, String(10000000000 + Math.floor(Math.random() * 8e10)), `extrato-${clientId}@example.test`]
  );
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() - interval '2 day', now() + interval '1 day', $4, $5)`,
    [reservationId, roomId, clientId, status, total]
  );
  await pool.query(
    "INSERT INTO reservation_guests (id, reservation_id, name, age, cpf) VALUES ($1, $2, 'Lia Exemplo Souza', 7, '98765432100')",
    [randomUUID(), reservationId]
  );
  const cpf = (await pool.query<{ cpf: string }>("SELECT cpf FROM clients WHERE id = $1", [clientId])).rows[0].cpf;
  return { reservationId, clientId, cpf };
}

async function launch(reservationId: string, itemName: string, quantity: number) {
  const items = await (await api("/consumption-items")).json() as Array<{ id: string; name: string }>;
  const item = items.find((candidate) => candidate.name === itemName)!;
  const response = await api(`/reservations/${reservationId}/consumptions`, "receptionist", "POST", { itemId: item.id, quantity, idempotencyKey: randomUUID() });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function pay(reservationId: string, amount: number) {
  await pool.query(
    "INSERT INTO reservation_payments (id, reservation_id, stage, method, amount) VALUES ($1, $2, 'CheckIn', 'Pix', $3)",
    [randomUUID(), reservationId, amount]
  );
}

test("extrato em PDF: conta igual à da reserva, sem cancelado e com CPF só do titular", async () => {
  const { reservationId, cpf } = await reservationFixture("EmAndamento");
  await launch(reservationId, "Coca-Cola lata 350 ml", 2);
  const wrong = await launch(reservationId, "Água mineral 500 ml", 1);
  assert.equal((await api(`/reservations/${reservationId}/consumptions/${wrong.id}/cancel`, "receptionist", "POST", { reason: "quarto errado" })).status, 200);
  await pay(reservationId, 500);

  const response = await api(`/reservations/${reservationId}/statement.pdf`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-disposition") ?? "", /attachment; filename="extrato-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf"/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");

  const data = await loadStatementData(reservationId, { kind: "blank" });
  const detail = await (await api(`/reservations/${reservationId}`)).json() as { balanceDue: number };
  assert.deepEqual(
    [data.dailyTotal, data.consumptionsTotal, data.paidTotal, data.balanceDue],
    [500, 14, 500, 14]
  );
  assert.equal(data.balanceDue, detail.balanceDue, "saldo do extrato = saldo da reserva");
  assert.deepEqual(data.consumptions.map((item) => [item.itemName, item.quantity, item.amount]), [["Coca-Cola lata 350 ml", 2, 14]]);
  assert.equal(data.holder.cpf, `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`, "CPF completo do titular");
  assert.deepEqual(data.companions, ["Lia Exemplo Souza"]);
  assert.ok(!JSON.stringify(data).includes("98765432100"), "sem CPF do acompanhante");
  assert.equal(data.term.kind, "blank", "com consumo, o termo aparece");
});

test("extrato: sem consumo não tem termo; antes do check-in e reserva inexistente recusam", async () => {
  const { reservationId } = await reservationFixture("Concluída");
  assert.equal((await api(`/reservations/${reservationId}/statement.pdf`, "admin")).status, 200);
  assert.equal((await loadStatementData(reservationId, { kind: "blank" })).term.kind, "none");

  const confirmed = await reservationFixture("Confirmada");
  assert.equal((await api(`/reservations/${confirmed.reservationId}/statement.pdf`)).status, 409);
  assert.equal((await api(`/reservations/${randomUUID()}/statement.pdf`)).status, 404);
  assert.equal((await api(`/reservations/${reservationId}/statement.pdf`, null)).status, 401);
});
