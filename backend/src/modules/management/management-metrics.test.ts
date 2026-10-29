import assert from "node:assert/strict";
import test from "node:test";
import {
  daysInMonth,
  monthEndExclusive,
  nightTotalsByDay,
  occupancyBand,
  periodMetrics,
  shiftMonth,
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
