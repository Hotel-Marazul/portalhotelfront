import assert from "node:assert/strict";
import test from "node:test";
import {
  dailyGoals,
  daysInMonth,
  granularity,
  isCivilDate,
  monthEndExclusive,
  nightTotalsByDay,
  occupancyBand,
  periodDayCount,
  periodGroups,
  periodMetrics,
  periodMonths,
  previousPeriod,
  shiftMonth,
  shiftYear,
  stayNights,
  sumNightTotals
} from "./management-metrics.js";

test("reserva que atravessa o mês divide a receita pelas noites", () => {
  const stay = { checkIn: "2026-10-30", checkOut: "2026-11-02", totalPrice: 900 };
  const october = sumNightTotals(nightTotalsByDay([stay], "2026-10-01", "2026-11-01").values());
  const november = sumNightTotals(nightTotalsByDay([stay], "2026-11-01", "2026-12-01").values());
  assert.deepEqual(october, { revenue: 600, roomNights: 2 });
  assert.deepEqual(november, { revenue: 300, roomNights: 1 });
});

test("entrada e saída no mesmo dia contam como uma noite no dia da entrada", () => {
  assert.deepEqual(stayNights({ checkIn: "2026-10-12", checkOut: "2026-10-12" }), ["2026-10-12"]);
  const days = nightTotalsByDay([{ checkIn: "2026-10-12", checkOut: "2026-10-12", totalPrice: 250 }], "2026-10-01", "2026-11-01");
  assert.deepEqual(days.get("2026-10-12"), { revenue: 250, roomNights: 1 });
  assert.equal(days.size, 31);
});

test("ocupação, diária média e RevPAR", () => {
  assert.deepEqual(periodMetrics({ revenue: 60000, roomNights: 150 }, 10, 30), {
    revenue: 60000,
    roomNights: 150,
    availableRoomNights: 300,
    occupancy: 50,
    averageDailyRate: 400,
    revpar: 200
  });
});

test("mês sem noites vendidas não tem diária média nem RevPAR", () => {
  const metrics = periodMetrics({ revenue: 0, roomNights: 0 }, 10, 31);
  assert.equal(metrics.occupancy, 0);
  assert.equal(metrics.averageDailyRate, null);
  assert.equal(metrics.revpar, null);
});

test("faixas do já reservado", () => {
  assert.deepEqual([48, 50, 64, 65, 80, 82].map(occupancyBand), [0, 1, 1, 2, 2, 3]);
});

test("meses civis", () => {
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-10", 12), "2027-10");
  assert.equal(monthEndExclusive("2026-12"), "2027-01-01");
  assert.equal(daysInMonth("2028-02"), 29);
});

test("período anterior e mesmas datas do ano anterior", () => {
  assert.deepEqual(previousPeriod("2026-10-01", "2026-10-15"), { from: "2026-09-16", to: "2026-09-30" });
  assert.equal(shiftYear("2028-02-29", -1), "2027-02-28");
  assert.equal(shiftYear("2026-10-27", -1), "2025-10-27");
  assert.equal(periodDayCount("2026-01-01", "2026-12-31"), 365);
  assert.ok(isCivilDate("2028-02-29"));
  assert.ok(!isCivilDate("2026-02-30"));
  assert.ok(!isCivilDate("2026-1-01"));
});

test("agrupamento do gráfico por tamanho do período", () => {
  assert.equal(granularity(62), "day");
  assert.equal(granularity(63), "week");
  assert.equal(granularity(186), "week");
  assert.equal(granularity(187), "month");
  const weeks = periodGroups("2026-08-01", "2026-10-31", "week");
  assert.equal(weeks.length, 14);
  assert.deepEqual(weeks.at(-1), { start: "2026-10-31", end: "2026-10-31" });
  const months = periodGroups("2026-01-15", "2026-12-31", "month");
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { start: "2026-01-15", end: "2026-01-31" });
  assert.equal(periodGroups("2026-10-01", "2026-10-31", "day").length, 31);
});

test("meta do período soma a meta diária de cada mês", () => {
  const goals = new Map([["2026-10", 31000], ["2026-11", 30000]]);
  const days = dailyGoals("2026-10-25", "2026-11-05", goals);
  assert.ok(days);
  assert.equal([...days.values()].reduce((sum, value) => sum + value, 0), 12000);
  assert.equal(dailyGoals("2026-10-25", "2026-11-05", new Map([["2026-10", 31000]])), null);
  assert.deepEqual(periodMonths("2026-12-20", "2027-01-05"), ["2026-12", "2027-01"]);
});
