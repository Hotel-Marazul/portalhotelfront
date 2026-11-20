import assert from "node:assert/strict";
import test from "node:test";

process.env.JWT_SECRET ??= "jwt-test-secret-0123456789";
process.env.DB_USER ??= "test";
process.env.DB_PASSWORD ??= "test";

const { defaultSeason } = await import("./seasons.service.js");

const seasons = [
  { id: "c", startsOn: "2027-12-01", endsOn: "2028-03-01" },
  { id: "b", startsOn: "2026-12-01", endsOn: "2027-03-01" },
  { id: "a", startsOn: "2025-12-01", endsOn: "2026-03-01" }
];

test("temporada padrão: a atual, depois a mais recente que começou, depois a próxima", () => {
  assert.equal(defaultSeason(seasons, "2027-01-10")?.id, "b");
  assert.equal(defaultSeason(seasons, "2027-03-01")?.id, "b", "o fim é exclusivo: no dia 01/03 fica a mais recente");
  assert.equal(defaultSeason(seasons, "2027-06-01")?.id, "b");
  assert.equal(defaultSeason(seasons, "2025-01-01")?.id, "a", "antes de todas, a próxima");
  assert.equal(defaultSeason([], "2027-01-01"), null);
});
