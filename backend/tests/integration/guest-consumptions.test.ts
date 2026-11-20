import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "platform_admin" | "admin" | "receptionist";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["platform_admin", "admin", "receptionist"] as Role[]) {
    const id = randomUUID();
    const email = `consumo-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Consumo ${role}`, email, role]);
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

function api(path: string, role: Role = "admin", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${users[role].token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

type Item = { id: string; name: string; unitPrice: number; active: boolean };

test("itens de consumo: iniciais, só o Gerente escreve, preço no histórico", async () => {
  const items = await (await api("/consumption-items", "receptionist")).json() as Item[];
  assert.deepEqual(
    items.map((item) => [item.name, item.unitPrice]),
    [["Água mineral 500 ml", 5], ["Coca-Cola 600 ml", 10], ["Coca-Cola lata 350 ml", 7]]
  );
  const can = items.find((item) => item.name === "Coca-Cola lata 350 ml")!;

  assert.equal((await api(`/consumption-items/${can.id}`, "receptionist", "PUT", { name: can.name, unitPrice: 1 })).status, 403);
  assert.equal((await api("/consumption-items", "receptionist", "POST", { name: "Suco", unitPrice: 8 })).status, 403);
  assert.equal((await api(`/consumption-items/${can.id}/deactivate`, "receptionist", "POST")).status, 403);

  const updated = await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 8 });
  assert.equal(updated.status, 200);
  const audit = await pool.query<{ actor_user_id: string; details: Record<string, unknown> }>(
    "SELECT actor_user_id, details FROM audit_events WHERE action = 'consumption_item_changed' AND target_id = $1", [can.id]
  );
  assert.equal(audit.rows[0].actor_user_id, users.admin.id);
  assert.deepEqual(audit.rows[0].details, { name: "Coca-Cola lata 350 ml", changes: { unitPrice: { before: 7, after: 8 } } });
  assert.equal((await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 7 })).status, 200);

  assert.equal((await api("/consumption-items", "platform_admin", "POST", { name: "coca-cola 600 ML", unitPrice: 9 })).status, 409, "nome repetido");
  assert.equal((await api("/consumption-items", "admin", "POST", { name: "Suco", unitPrice: 0 })).status, 400);
  const juice = await api("/consumption-items", "admin", "POST", { name: "Suco de laranja 300 ml", unitPrice: 8.5 });
  assert.equal(juice.status, 201);
  const juiceItem = await juice.json() as Item;

  // Desativar tira da lista da recepção; o Gerente ainda vê com includeInactive.
  assert.equal((await api(`/consumption-items/${juiceItem.id}/deactivate`, "admin", "POST")).status, 200);
  const deskList = await (await api("/consumption-items?includeInactive=true", "receptionist")).json() as Item[];
  assert.ok(!deskList.some((item) => item.id === juiceItem.id), "recepção não vê desativado");
  const managerList = await (await api("/consumption-items?includeInactive=true", "admin")).json() as Item[];
  assert.ok(managerList.some((item) => item.id === juiceItem.id && !item.active));
  const duplicate = await api("/consumption-items", "admin", "POST", { name: "SUCO DE LARANJA 300 ml", unitPrice: 9 });
  assert.equal(duplicate.status, 409);
  assert.deepEqual((await duplicate.json() as { details: unknown }).details, { code: "inactive_duplicate", id: juiceItem.id });

  // Água desativada não volta numa nova subida.
  const water = items.find((item) => item.name === "Água mineral 500 ml")!;
  assert.equal((await api(`/consumption-items/${water.id}/deactivate`, "admin", "POST")).status, 200);
  await initializeDatabase();
  const afterBoot = await pool.query<{ active: boolean }>("SELECT active FROM consumption_items WHERE LOWER(name) = LOWER('Água mineral 500 ml')");
  assert.deepEqual(afterBoot.rows.map((row) => row.active), [false]);
  assert.equal((await api(`/consumption-items/${water.id}/reactivate`, "admin", "POST")).status, 200);
});

async function reservationFixture(status: string, total = 500) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Consumo ${categoryId}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)",
    [roomId, Math.floor(Math.random() * 1e8), categoryId]);
  await pool.query("INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Hóspede Consumo', $2, $3, '00000000000')",
    [clientId, String(Math.floor(Math.random() * 1e11)).padStart(11, "0"), `consumo-${clientId}@example.test`]);
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() - interval '1 day', now() + interval '1 day', $4, $5)`,
    [reservationId, roomId, clientId, status, total]
  );
  return reservationId;
}

async function itemByName(name: string) {
  return ((await (await api("/consumption-items", "receptionist")).json()) as Item[]).find((item) => item.name === name)!;
}

type Launch = { id: string; itemName: string; unitPrice: number; quantity: number; amount: number; cancelledAt: string | null; cancelReason: string | null; createdBy: string | null };

test("lançar e cancelar consumo na reserva", async () => {
  const hosted = await reservationFixture("EmAndamento");
  const can = await itemByName("Coca-Cola lata 350 ml");
  const launch = (reservationId: string, body: Record<string, unknown>, role: Role = "receptionist") =>
    api(`/reservations/${reservationId}/consumptions`, role, "POST", { idempotencyKey: randomUUID(), ...body });

  const two = await launch(hosted, { itemId: can.id, quantity: 2 });
  assert.equal(two.status, 201);
  const first = await two.json() as Launch;
  assert.deepEqual([first.itemName, first.unitPrice, first.quantity, first.amount, first.createdBy], ["Coca-Cola lata 350 ml", 7, 2, 14, "Consumo receptionist"]);

  // Preço congelado: muda para 8 e o próximo sai a 8.
  assert.equal((await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 8 })).status, 200);
  const next = await (await launch(hosted, { itemId: can.id, quantity: 1 })).json() as Launch;
  assert.equal(next.unitPrice, 8);
  let list = await (await api(`/reservations/${hosted}/consumptions`, "receptionist")).json() as { items: Launch[]; total: number };
  assert.deepEqual(list.items.map((item) => item.amount), [14, 8]);
  assert.equal(list.total, 22);
  assert.equal((await api(`/consumption-items/${can.id}`, "admin", "PUT", { name: can.name, unitPrice: 7 })).status, 200);

  // Duplo clique: mesma chave, um lançamento só.
  const key = randomUUID();
  const water = await itemByName("Água mineral 500 ml");
  const [a, b] = await Promise.all([
    launch(hosted, { itemId: water.id, quantity: 1, idempotencyKey: key }),
    launch(hosted, { itemId: water.id, quantity: 1, idempotencyKey: key })
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.equal((await launch(hosted, { itemId: water.id, quantity: 3, idempotencyKey: key })).status, 409, "mesma chave, outro conteúdo");

  // Andamento: só hospedada ou concluída.
  for (const status of ["Pendente", "Confirmada", "Cancelada"]) {
    const reservation = await reservationFixture(status);
    assert.equal((await launch(reservation, { itemId: can.id, quantity: 1 })).status, 409, status);
  }
  const finished = await reservationFixture("Concluída");
  assert.equal((await launch(finished, { itemId: can.id, quantity: 1 })).status, 201, "frigobar conferido na saída");

  // Item desativado: 400 no lançamento, os antigos continuam.
  const juice = await (await api("/consumption-items", "admin", "POST", { name: `Suco ${randomUUID().slice(0, 6)}`, unitPrice: 9 })).json() as Item;
  assert.equal((await launch(hosted, { itemId: juice.id, quantity: 1 })).status, 201);
  assert.equal((await api(`/consumption-items/${juice.id}/deactivate`, "admin", "POST")).status, 200);
  assert.equal((await launch(hosted, { itemId: juice.id, quantity: 1 })).status, 400);
  assert.equal((await launch(hosted, { itemId: can.id, quantity: 100 })).status, 400, "quantidade acima de 99");

  // Cancelar com motivo: sai do total, fica listado.
  assert.equal((await api(`/reservations/${hosted}/consumptions/${first.id}/cancel`, "receptionist", "POST", { reason: "" })).status, 400);
  const cancelled = await api(`/reservations/${hosted}/consumptions/${first.id}/cancel`, "receptionist", "POST", { reason: "lançado no quarto errado" });
  assert.equal(cancelled.status, 200);
  assert.equal((await api(`/reservations/${hosted}/consumptions/${first.id}/cancel`, "admin", "POST", { reason: "de novo" })).status, 409);
  list = await (await api(`/reservations/${hosted}/consumptions`, "receptionist")).json() as { items: Launch[]; total: number };
  const gone = list.items.find((item) => item.id === first.id)!;
  assert.equal(gone.cancelReason, "lançado no quarto errado");
  assert.ok(gone.cancelledAt);
  assert.equal(list.total, 8 + 5 + 9, "lata a 8, água e suco; as duas latas canceladas saem");

  const events = await pool.query<{ action: string; reason: string | null }>(
    "SELECT action, reason FROM reservation_events WHERE reservation_id = $1 AND action LIKE 'consumption_%' ORDER BY created_at", [hosted]
  );
  assert.equal(events.rows.filter((row) => row.action === "consumption_added").length, 4);
  assert.deepEqual(events.rows.filter((row) => row.action === "consumption_cancelled").map((row) => row.reason), ["lançado no quarto errado"]);
  assert.equal((await api(`/reservations/${randomUUID()}/consumptions`, "receptionist")).status, 404);
});

test("conta da reserva: diárias + consumos no saldo, no pagamento, na Gestão e no Financeiro", async () => {
  const reservationId = await reservationFixture("EmAndamento", 500);
  const can = await itemByName("Coca-Cola lata 350 ml");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const pay = (amount: number) => api(`/reservations/${reservationId}/payments`, "receptionist", "POST", { stage: "CheckOut", method: "Pix", amount, idempotencyKey: randomUUID() });
  const detail = async () => await (await api(`/reservations/${reservationId}`, "receptionist")).json() as { totalPrice: number; consumptionsTotal: number; totalPaid: number; balanceDue: number; financialException: unknown };
  const management = async () => (await (await api(`/management/period?from=${today}&to=${today}`, "admin")).json() as { kpis: { forecast: number; toReceive: number } }).kpis;
  const season = await (await api("/seasons", "platform_admin", "POST", { name: "Temporada consumo", startsOn: today.slice(0, 8) + "01", endsOn: new Date(Date.parse(`${today}T00:00:00Z`) + 200 * 86_400_000).toISOString().slice(0, 10) })).json() as { id: string };
  const receivable = async () => (await (await api(`/finance/summary?seasonId=${season.id}`, "platform_admin")).json() as { receivable: number }).receivable;

  assert.equal((await pay(500)).status, 201);
  const before = { management: await management(), receivable: await receivable() };
  assert.equal((await detail()).balanceDue, 0);

  assert.equal((await api(`/reservations/${reservationId}/consumptions`, "receptionist", "POST", { itemId: can.id, quantity: 2, idempotencyKey: randomUUID() })).status, 201);
  const owing = await detail();
  assert.deepEqual([owing.totalPrice, owing.consumptionsTotal, owing.totalPaid, owing.balanceDue, owing.financialException], [500, 14, 500, 14, null]);

  const after = await management();
  assert.equal(after.forecast, before.management.forecast, "a receita da Gestão não inclui consumo");
  assert.equal(Math.round((after.toReceive - before.management.toReceive) * 100), 1400, "o a receber da Gestão inclui o consumo");
  assert.equal(Math.round(((await receivable()) - before.receivable) * 100), 1400, "o a receber do Financeiro inclui o consumo");
  assert.equal((await pool.query<{ total_price: string }>("SELECT total_price::text FROM reservations WHERE id = $1", [reservationId])).rows[0].total_price, "500.00", "total_price não muda");

  assert.equal((await pay(15)).status, 409, "acima da conta");
  assert.equal((await pay(14)).status, 201, "paga o consumo");
  const settled = await detail();
  assert.deepEqual([settled.totalPaid, settled.balanceDue, settled.financialException], [514, 0, null], "pagar o consumo não é excesso");
});
