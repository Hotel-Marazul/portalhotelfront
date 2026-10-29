import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { pool } from "../../src/db/client.js";
import { formatHotelDate } from "../../src/utils/reservation.js";
import { addCivilDays, monthStart, shiftMonth } from "../../src/modules/management/management-metrics.js";
import { startManagementFixture } from "./management-fixture.js";

type Alert = { kind: string; [key: string]: unknown };

let fixture: Awaited<ReturnType<typeof startManagementFixture>>;
const today = formatHotelDate(new Date());
const currentMonth = today.slice(0, 7);
const previousMonth = shiftMonth(currentMonth, -1);
const nextMonth = shiftMonth(currentMonth, 1);
const nextLastYear = shiftMonth(nextMonth, -12);

async function alerts(): Promise<Alert[]> {
  const response = await fixture.request("/api/management/attention", fixture.admin);
  assert.equal(response.status, 200);
  return (await response.json()).alerts;
}

const night = (month: string, day: number) => ({ checkIn: addCivilDays(monthStart(month), day), checkOut: addCivilDays(monthStart(month), day + 1) });

before(async () => {
  fixture = await startManagementFixture();
});

after(() => fixture.close());

test("sem reservas e sem ano anterior, o próximo mês abaixo de 50% alerta", async () => {
  const [weak, ...rest] = await alerts();
  assert.equal(rest.length, 0);
  assert.equal(weak.kind, "weak-month");
  assert.equal(weak.month, nextMonth);
  assert.equal(weak.occupancy, 0);
  assert.equal(weak.previousYearOccupancy, null);
  assert.equal(weak.href, "/categoria");
});

test("queda de diária de R$ 15 não alerta; de R$ 30 alerta com os descontos", async () => {
  const { rooms } = fixture;
  // Tudo no dia 1, para valer qualquer que seja hoje (os indicadores do mês atual param em hoje).
  await fixture.insertStay({ room: rooms.a1, ...night(previousMonth, 0), total: 300, status: "Concluída", paid: 300 });
  await fixture.insertStay({ room: rooms.a2, ...night(currentMonth, 0), total: 285, paid: 285 });
  assert.ok(!(await alerts()).some((alert) => alert.kind === "rate-drop"));

  await fixture.insertStay({ room: rooms.a1, ...night(currentMonth, 0), total: 255, paid: 255, discount: 30 });
  const drop = (await alerts()).find((alert) => alert.kind === "rate-drop");
  assert.ok(drop);
  assert.equal(drop.categoryId, fixture.categories.a);
  assert.equal(drop.change, -30);
  assert.equal(drop.discountedReservations, 1);
});

test("saldo vencido entra no alerta com a reserva", async () => {
  const id = await fixture.insertStay({ room: fixture.rooms.b1, ...night(previousMonth, 5), total: 200 });
  const overdue = (await alerts()).find((alert) => alert.kind === "overdue");
  assert.ok(overdue);
  assert.equal(overdue.amount, 200);
  assert.equal(overdue.oldestCheckOut, addCivilDays(monthStart(previousMonth), 6));
  assert.deepEqual((overdue.reservations as Array<{ id: string }>).map((row) => row.id), [id]);
});

test("com ano anterior, o próximo mês compara com ele", async () => {
  const { rooms } = fixture;
  await fixture.insertStay({ room: rooms.b1, ...night(nextLastYear, 2), total: 200, status: "Concluída", paid: 200 });
  await fixture.insertStay({ room: rooms.a1, ...night(nextMonth, 2), total: 300, paid: 300 });
  await fixture.insertStay({ room: rooms.a2, ...night(nextMonth, 2), total: 300, paid: 300 });
  assert.ok(!(await alerts()).some((alert) => alert.kind === "weak-month"));

  await fixture.insertStay({ room: rooms.a1, ...night(nextLastYear, 4), total: 300, status: "Concluída", paid: 300 });
  await fixture.insertStay({ room: rooms.a2, ...night(nextLastYear, 4), total: 300, status: "Concluída", paid: 300 });
  const weak = (await alerts()).find((alert) => alert.kind === "weak-month");
  assert.ok(weak);
  assert.equal(weak.previousYearMonth, nextLastYear);
  assert.ok((weak.difference as number) < 0);
});

test("tarifa sazonal nos próximos 60 dias, com as noites já vendidas", async () => {
  const from = addCivilDays(today, 47);
  await pool.query(
    `UPDATE categories SET rate_valid_from = $2::date, rate_valid_until = $3::date WHERE id = $1`,
    [fixture.categories.a, from, addCivilDays(from, 30)]
  );
  await fixture.insertStay({ room: fixture.rooms.a1, checkIn: from, checkOut: addCivilDays(from, 1), total: 300, paid: 300 });
  const list = await alerts();
  const season = list.find((alert) => alert.kind === "season");
  assert.ok(season);
  assert.equal(season.from, from);
  assert.equal(season.soldShare, 1.7);
  assert.deepEqual(list.map((alert) => alert.kind).filter((kind) => kind !== "weak-month"), ["overdue", "rate-drop", "season"]);

  await pool.query(`UPDATE categories SET rate_valid_from = $2::date WHERE id = $1`, [fixture.categories.a, addCivilDays(today, 61)]);
  assert.ok(!(await alerts()).some((alert) => alert.kind === "season"));
});

test("alertas são só do gerente", async () => {
  assert.equal((await fixture.request("/api/management/attention", fixture.receptionist)).status, 403);
});
