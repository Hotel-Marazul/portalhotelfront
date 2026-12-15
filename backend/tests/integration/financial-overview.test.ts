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
    const email = `financeiro-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Financeiro ${role}`, email, role]);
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

function api(path: string, role: Role = "platform_admin", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${users[role].token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("temporadas: só o Administrador, sem sobreposição e com histórico", async () => {
  for (const role of ["admin", "receptionist"] as Role[]) {
    assert.equal((await api("/seasons", role)).status, 403, `${role} não lista`);
    assert.equal((await api("/seasons", role, "POST", { name: "X", startsOn: "2030-12-01", endsOn: "2031-03-01" })).status, 403);
  }

  const created = await api("/seasons", "platform_admin", "POST", { name: "Verão 2030/31", startsOn: "2030-12-01", endsOn: "2031-03-01" });
  assert.equal(created.status, 201);
  const summer = await created.json() as { id: string; startsOn: string; endsOn: string };
  assert.deepEqual([summer.startsOn, summer.endsOn], ["2030-12-01", "2031-03-01"]);

  const overlapping = await api("/seasons", "platform_admin", "POST", { name: "Carnaval 2031", startsOn: "2031-02-15", endsOn: "2031-04-01" });
  assert.equal(overlapping.status, 409);
  assert.match((await overlapping.json() as { message: string }).message, /Verão 2030\/31/);

  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "Outono 2031", startsOn: "2031-03-01", endsOn: "2031-05-01" })).status, 201, "encostada");
  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "verão 2030/31", startsOn: "2032-12-01", endsOn: "2033-03-01" })).status, 409, "nome repetido");
  assert.equal((await api("/seasons", "platform_admin", "POST", { name: "Invertida", startsOn: "2034-03-01", endsOn: "2034-02-01" })).status, 400);

  // Duas gravações ao mesmo tempo no mesmo período: só uma fica.
  const [a, b] = await Promise.all([
    api("/seasons", "platform_admin", "POST", { name: "Inverno A", startsOn: "2035-06-01", endsOn: "2035-08-01" }),
    api("/seasons", "platform_admin", "POST", { name: "Inverno B", startsOn: "2035-07-01", endsOn: "2035-09-01" })
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);

  const edited = await api(`/seasons/${summer.id}`, "platform_admin", "PATCH", { name: "Verão 2030/31", startsOn: "2030-12-15", endsOn: "2031-03-01" });
  assert.equal(edited.status, 200);
  const audit = await pool.query<{ action: string; actor_user_id: string; details: Record<string, unknown> }>(
    "SELECT action, actor_user_id, details FROM audit_events WHERE target_type = 'season' AND target_id = $1 ORDER BY occurred_at", [summer.id]
  );
  assert.deepEqual(audit.rows.map((row) => row.action), ["season_created", "season_updated"]);
  assert.equal(audit.rows[0].actor_user_id, users.platform_admin.id);
  assert.deepEqual(audit.rows[1].details, { name: "Verão 2030/31", changes: { startsOn: { before: "2030-12-01", after: "2030-12-15" } } });

  const list = await (await api("/seasons")).json() as { seasons: Array<{ name: string }>; defaultSeasonId: string | null };
  assert.ok(list.seasons.some((season) => season.name === "Outono 2031"));
});

async function reservationFixture(checkIn: string, status: string, total: number) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Financeiro ${categoryId}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)",
    [roomId, Math.floor(Math.random() * 1e8), categoryId]);
  await pool.query("INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Cliente Financeiro', $2, $3, '00000000000')",
    [clientId, String(Math.floor(Math.random() * 1e11)).padStart(11, "0"), `fin-${clientId}@example.test`]);
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, $4::timestamptz, $4::timestamptz + interval '2 days', $5, $6)`,
    [reservationId, roomId, clientId, checkIn, status, total]
  );
  return reservationId;
}

async function payment(reservationId: string, amount: number, createdAt: string, reverses?: string) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO reservation_payments (id, reservation_id, stage, method, amount, note, idempotency_key, entry_type, reversed_payment_id, created_at)
     VALUES ($1, $2, 'Confirmacao', 'Pix', $3, '', $4, $5, $6, $7)`,
    [id, reservationId, amount, randomUUID(), reverses ? "reversal" : "payment", reverses ?? null, createdAt]
  );
  return id;
}

test("resumo: recebido das reservas da temporada e a receber", async () => {
  const season = await (await api("/seasons", "platform_admin", "POST", { name: "Verão 2040/41", startsOn: "2040-12-01", endsOn: "2041-03-01" })).json() as { id: string };

  // Sinal de outubro para janeiro: entra no Verão.
  const january = await reservationFixture("2041-01-10T17:00:00Z", "Confirmada", 1000);
  await payment(january, 300, "2040-10-05T12:00:00Z");
  // Pagamento de 100 com estorno de 40: conta 60.
  const february = await reservationFixture("2041-02-20T17:00:00Z", "Confirmada", 500);
  const paid = await payment(february, 100, "2041-02-20T18:00:00Z");
  await payment(february, -40, "2041-02-21T10:00:00Z", paid);
  // Cancelada: o que ficou pago conta, o saldo não.
  const cancelled = await reservationFixture("2040-12-20T17:00:00Z", "Cancelada", 800);
  await payment(cancelled, 200, "2040-11-01T12:00:00Z");
  // Check-in em 01/03, fim exclusivo, e antes do início: fora.
  const after = await reservationFixture("2041-03-01T17:00:00Z", "Confirmada", 700);
  await payment(after, 700, "2041-02-28T12:00:00Z");
  const before = await reservationFixture("2040-11-30T17:00:00Z", "Confirmada", 400);
  await payment(before, 50, "2040-11-01T12:00:00Z");
  // Reserva legada paga a mais não deixa o a receber negativo.
  const overpaid = await reservationFixture("2041-01-20T17:00:00Z", "Concluída", 100);
  await payment(overpaid, 150, "2041-01-20T18:00:00Z");
  // Estadia dividida (mesmo grupo): o sinal maior que a diária da original abate o saldo das partes.
  const splitOriginal = await reservationFixture("2041-01-26T17:00:00Z", "Confirmada", 670);
  const splitStay = await reservationFixture("2041-01-27T17:00:00Z", "Confirmada", 860);
  const splitMove = await reservationFixture("2041-01-27T17:00:00Z", "Confirmada", 860);
  await pool.query("UPDATE reservations SET booking_group_id = $1 WHERE id = ANY($2::uuid[])", [randomUUID(), [splitOriginal, splitStay, splitMove]]);
  await payment(splitOriginal, 1000, "2041-01-02T12:00:00Z");

  assert.equal((await api(`/finance/summary?seasonId=${season.id}`, "admin")).status, 403);
  const response = await api(`/finance/summary?seasonId=${season.id}`);
  assert.equal(response.status, 200);
  const summary = await response.json() as { season: { id: string }; received: number; receivable: number; reservations: number };
  assert.equal(summary.season.id, season.id);
  assert.equal(summary.received, 300 + 60 + 200 + 150 + 1000, "sinal, estorno, cancelada, paga a mais e sinal do grupo");
  assert.equal(summary.receivable, (1000 - 300) + (500 - 60) + (670 + 860 + 860 - 1000), "só as não canceladas, sem negativo, grupo compensado");
  assert.equal(summary.reservations, 6);

  assert.equal((await api(`/finance/summary?seasonId=${randomUUID()}`)).status, 404);
  assert.equal((await api("/finance/summary?seasonId=nao-e-uuid")).status, 400);
});

test("despesas: lançar, editar com versão e histórico", async () => {
  const season = await (await api("/seasons", "platform_admin", "POST", { name: "Verão 2042/43", startsOn: "2042-12-01", endsOn: "2043-03-01" })).json() as { id: string };
  const body = { seasonId: season.id, supplier: "Elétrica Praia", category: "maintenance", description: "Troca de disjuntor", invoiceDate: "2042-11-20", amount: 500, dueDate: "2999-01-01" };

  assert.equal((await api("/expenses", "admin", "POST", body)).status, 403, "Gerente não lança");
  assert.equal((await api("/expenses", "platform_admin", "POST", { ...body, category: "festa" })).status, 400, "categoria fora da lista");
  assert.equal((await api("/expenses", "platform_admin", "POST", { ...body, amount: 0 })).status, 400, "total zero");
  assert.equal((await api("/expenses", "platform_admin", "POST", { ...body, amount: 10.555 })).status, 400, "três casas");
  assert.equal((await api("/expenses", "platform_admin", "POST", { ...body, seasonId: randomUUID() })).status, 400, "temporada inexistente");

  const created = await api("/expenses", "platform_admin", "POST", body);
  assert.equal(created.status, 201);
  const expense = await created.json() as { id: string; status: string; amount: number; version: number; seasonName: string };
  assert.deepEqual([expense.status, expense.amount, expense.version, expense.seasonName], ["open", 500, 1, "Verão 2042/43"]);

  const open = await (await api(`/expenses?seasonId=${season.id}&status=open`)).json() as Array<{ id: string }>;
  assert.deepEqual(open.map((item) => item.id), [expense.id], "aparece em a pagar");
  assert.equal(((await (await api(`/expenses?seasonId=${season.id}&status=overdue`)).json()) as unknown[]).length, 0);

  const edited = await api(`/expenses/${expense.id}`, "platform_admin", "PATCH", { ...body, amount: 520.5, version: 1 });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json() as { version: number }).version, 2);
  const stale = await api(`/expenses/${expense.id}`, "platform_admin", "PATCH", { ...body, amount: 999, version: 1 });
  assert.equal(stale.status, 409, "versão velha");
  const amount = await pool.query<{ amount: string }>("SELECT amount::text FROM expenses WHERE id = $1", [expense.id]);
  assert.equal(amount.rows[0].amount, "520.50", "a alteração do outro continua");

  const audit = await pool.query<{ action: string; details: Record<string, unknown> }>(
    "SELECT action, details FROM audit_events WHERE target_type = 'expense' AND target_id = $1 ORDER BY occurred_at", [expense.id]
  );
  assert.deepEqual(audit.rows.map((row) => row.action), ["expense_created", "expense_updated"]);
  assert.deepEqual(audit.rows[1].details, { supplier: "Elétrica Praia", changes: { amount: { before: 500, after: 520.5 } } });

  // Falha ao gravar o histórico: nada é gravado.
  await pool.query(`
    CREATE OR REPLACE FUNCTION audit_events_fail() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'falha simulada do histórico'; END $$ LANGUAGE plpgsql;
    CREATE TRIGGER audit_events_fail BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_fail();
  `);
  try {
    assert.equal((await api("/expenses", "platform_admin", "POST", { ...body, supplier: "Sem histórico" })).status, 500);
    assert.equal((await api(`/expenses/${expense.id}`, "platform_admin", "PATCH", { ...body, amount: 1, version: 2 })).status, 500);
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS audit_events_fail ON audit_events; DROP FUNCTION IF EXISTS audit_events_fail();");
  }
  assert.equal((await pool.query("SELECT 1 FROM expenses WHERE supplier = 'Sem histórico'")).rowCount, 0);
  assert.equal((await pool.query<{ amount: string }>("SELECT amount::text FROM expenses WHERE id = $1", [expense.id])).rows[0].amount, "520.50");
});

test("despesas: vencida, paga e anulada", async () => {
  const season = await (await api("/seasons", "platform_admin", "POST", { name: "Verão 2044/45", startsOn: "2044-12-01", endsOn: "2045-03-01" })).json() as { id: string };
  const base = { seasonId: season.id, supplier: "Gás Litoral", category: "utilities", description: "", invoiceDate: null, amount: 300 };
  const overdue = await (await api("/expenses", "platform_admin", "POST", { ...base, dueDate: "2001-01-10" })).json() as { id: string; status: string; version: number };
  assert.equal(overdue.status, "overdue", "vencimento já passou");
  const listed = async (status: string) => ((await (await api(`/expenses?seasonId=${season.id}&status=${status}`)).json()) as Array<{ id: string }>).map((item) => item.id);
  assert.deepEqual(await listed("overdue"), [overdue.id]);
  assert.deepEqual(await listed("open"), []);

  const paid = await api(`/expenses/${overdue.id}`, "platform_admin", "PATCH", { ...base, dueDate: "2001-01-10", paidOn: "2001-01-12", version: overdue.version });
  assert.equal(paid.status, 200);
  assert.equal((await paid.json() as { status: string }).status, "paid");
  assert.deepEqual(await listed("overdue"), []);
  assert.deepEqual(await listed("paid"), [overdue.id]);

  const toVoid = await (await api("/expenses", "platform_admin", "POST", { ...base, supplier: "Lançada errada", dueDate: "2999-01-01" })).json() as { id: string; version: number };
  assert.equal((await api(`/expenses/${toVoid.id}/void`, "admin", "POST", { reason: "Duplicada" })).status, 403);
  assert.equal((await api(`/expenses/${toVoid.id}/void`, "platform_admin", "POST", { reason: "" })).status, 400, "motivo obrigatório");
  const voided = await api(`/expenses/${toVoid.id}/void`, "platform_admin", "POST", { reason: "Lançada em duplicidade" });
  assert.equal(voided.status, 200);
  assert.equal((await voided.json() as { status: string }).status, "voided");
  assert.deepEqual(await listed("voided"), [toVoid.id]);
  assert.deepEqual(await listed("open"), []);
  assert.equal((await api(`/expenses/${toVoid.id}`, "platform_admin", "PATCH", { ...base, dueDate: "2999-01-01", version: 2 })).status, 409, "anulada não edita");
  assert.equal((await api(`/expenses/${toVoid.id}/void`, "platform_admin", "POST", { reason: "De novo" })).status, 409);

  const audit = await pool.query<{ actor_user_id: string; details: Record<string, unknown> }>(
    "SELECT actor_user_id, details FROM audit_events WHERE action = 'expense_voided' AND target_id = $1", [toVoid.id]
  );
  assert.equal(audit.rows[0].actor_user_id, users.platform_admin.id);
  assert.deepEqual(audit.rows[0].details, { supplier: "Lançada errada", amount: 300, reason: "Lançada em duplicidade" });
});

test("resumo: despesas, saldo, categorias e vencimentos", async () => {
  const season = await (await api("/seasons", "platform_admin", "POST", { name: "Verão 2046/47", startsOn: "2046-12-01", endsOn: "2047-03-01" })).json() as { id: string };
  const reservation = await reservationFixture("2047-01-05T17:00:00Z", "Confirmada", 12000);
  await payment(reservation, 10000, "2046-12-01T12:00:00Z");

  const launch = async (body: Record<string, unknown>) =>
    (await (await api("/expenses", "platform_admin", "POST", { seasonId: season.id, description: "", invoiceDate: null, ...body })).json()) as { id: string };
  await launch({ supplier: "Mercado", category: "food_beverage", amount: 2000, dueDate: "2046-12-10", paidOn: "2046-12-09" });
  await launch({ supplier: "Lavanderia", category: "cleaning_laundry", amount: 1500, dueDate: "2046-12-15", paidOn: "2046-12-15" });
  await launch({ supplier: "Encanador", category: "maintenance", amount: 400, dueDate: "2001-01-01" });
  await launch({ supplier: "Energia", category: "utilities", amount: 900, dueDate: "2999-02-01" });
  const voided = await launch({ supplier: "Duplicada", category: "food_beverage", amount: 5000, dueDate: "2999-01-01" });
  assert.equal((await api(`/expenses/${voided.id}/void`, "platform_admin", "POST", { reason: "Lançada duas vezes" })).status, 200);

  const summary = await (await api(`/finance/summary?seasonId=${season.id}`)).json() as {
    received: number; balance: number;
    expenses: { paid: number; open: number; overdue: number; openCount: number; overdueCount: number;
      byCategory: Array<{ category: string; total: number }>; upcoming: Array<{ supplier: string; overdue: boolean }> };
  };
  assert.equal(summary.received, 10000);
  assert.equal(summary.expenses.paid, 3500);
  assert.equal(summary.balance, 6500, "R$ 10.000,00 − R$ 3.500,00");
  assert.equal(summary.expenses.open, 900);
  assert.equal(summary.expenses.overdue, 400);
  assert.deepEqual([summary.expenses.openCount, summary.expenses.overdueCount], [1, 1]);
  assert.deepEqual(summary.expenses.byCategory, [
    { category: "food_beverage", total: 2000 },
    { category: "cleaning_laundry", total: 1500 },
    { category: "utilities", total: 900 },
    { category: "maintenance", total: 400 }
  ], "a anulada não entra");
  assert.deepEqual(summary.expenses.upcoming.map((item) => [item.supplier, item.overdue]), [["Encanador", true], ["Energia", false]]);
});
