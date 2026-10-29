import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { formatHotelDate } from "../../src/utils/reservation.js";
import { addCivilDays, daysInMonth, monthStart, shiftMonth } from "../../src/modules/management/management-metrics.js";
import { startManagementFixture, type StayInput, type TestUser } from "./management-fixture.js";

let fixture: Awaited<ReturnType<typeof startManagementFixture>>;
let admin: TestUser;
let receptionist: TestUser;
let rooms: Awaited<ReturnType<typeof startManagementFixture>>["rooms"];
let categories: Awaited<ReturnType<typeof startManagementFixture>>["categories"];
const request = (path: string, user?: TestUser, init: RequestInit = {}) => fixture.request(path, user, init);
const insertStay = (params: StayInput) => fixture.insertStay(params);

const currentMonth = formatHotelDate(new Date()).slice(0, 7);
const month = shiftMonth(currentMonth, -1);
const previous = shiftMonth(currentMonth, -2);
const lastYear = shiftMonth(month, -12);

before(async () => {
  fixture = await startManagementFixture();
  ({ admin, receptionist, rooms, categories } = fixture);

  // Atravessa do mês anterior para o mês: 3 noites de R$ 300, duas antes e uma dentro.
  await insertStay({ room: rooms.a1, checkIn: addCivilDays(monthStart(month), -2), checkOut: addCivilDays(monthStart(month), 1), total: 900, paid: 100 });
  await insertStay({ room: rooms.a2, checkIn: addCivilDays(monthStart(month), 3), checkOut: addCivilDays(monthStart(month), 5), total: 999, status: "Cancelada" });
  await insertStay({ room: rooms.b1, checkIn: addCivilDays(monthStart(previous), 4), checkOut: addCivilDays(monthStart(previous), 6), total: 400, status: "Concluída", paid: 400 });
  // Entrada e saída no mesmo dia: uma noite no dia da entrada.
  await insertStay({ room: rooms.a2, checkIn: addCivilDays(monthStart(month), 9), checkOut: addCivilDays(monthStart(month), 9), total: 250, status: "Concluída" });
});

after(() => fixture.close());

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
    days: daysInMonth(previous),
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

test("no mês atual, os indicadores param em hoje e o resto é já reservado", async () => {
  const today = formatHotelDate(new Date());
  const elapsed = Number(today.slice(8, 10));
  const body = await (await request("/api/management/month", admin)).json();
  // Do teste anterior: R$ 300 hoje e R$ 300 amanhã no a1, R$ 200 amanhã no b1.
  const tomorrowInMonth = addCivilDays(today, 1).startsWith(currentMonth);
  assert.equal(body.kpis.revenue, 300);
  assert.equal(body.kpis.realized, 300);
  assert.equal(body.kpis.roomNights, 1);
  assert.equal(body.kpis.forecast, tomorrowInMonth ? 800 : 300);
  assert.equal(body.kpis.booked, tomorrowInMonth ? 500 : 0);
  assert.equal(body.kpis.occupancy, Math.round((1 / (3 * elapsed)) * 1000) / 10);
  assert.equal(body.previousMonth.days, Math.min(elapsed, daysInMonth(month)));
  assert.equal(body.days.length, daysInMonth(currentMonth));
});

test("exportar o mês em CSV para o Excel", async () => {
  const response = await request(`/api/management/export?month=${month}`, admin);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/csv; charset=utf-8/);
  assert.equal(response.headers.get("content-disposition"), `attachment; filename="gestao-${month}.csv"`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = new TextDecoder().decode(bytes.slice(3)).trimEnd().split("\r\n");
  const days = daysInMonth(month);
  assert.equal(lines[0], "Data;Realizado;Já reservado;Quarto-noites;Ocupação (%)");
  const [year, monthNumber] = month.split("-");
  assert.match(lines[1], new RegExp(`^01/${monthNumber}/${year};300,00;0,00;1;`));
  assert.equal(lines[days + 1], "");
  assert.equal(lines[days + 2], "Categoria;Quartos;Ocupação (%);Diária média;RevPAR;Receita");
  assert.equal(lines.length, days + 2 + 1 + 2);
  assert.ok(lines.includes(`Luxo teste;2;${(Math.round((2 / (2 * days)) * 1000) / 10).toFixed(2).replace(".", ",")};275,00;${(Math.round((550 / (2 * days)) * 100) / 100).toFixed(2).replace(".", ",")};550,00`));
  assert.equal((await request(`/api/management/export?month=${month}`, receptionist)).status, 403);
});

test("gestão é só do gerente", async () => {
  assert.equal((await request("/api/management/month")).status, 401);
  const denied = await request("/api/management/month", receptionist);
  assert.equal(denied.status, 403);
  assert.doesNotMatch(await denied.text(), /receita|revenue/i);
});
