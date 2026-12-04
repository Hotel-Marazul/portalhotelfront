import assert from "node:assert/strict";
import test from "node:test";
import { managementCsv } from "./management-csv.js";

const category = (name: string) => ({ name, rooms: 2, occupancy: 50, averageDailyRate: 300, revpar: 150, revenue: -10 });

test("nome que o Excel leria como fórmula sai como texto", () => {
  const csv = managementCsv([], [category("=HYPERLINK(\"http://x\")"), category("+1"), category("@SUM(A1)"), category("-2")]);
  assert.match(csv, /\r\n"'=HYPERLINK\(""http:\/\/x""\)";2;/);
  assert.match(csv, /\r\n'\+1;2;/);
  assert.match(csv, /\r\n'@SUM\(A1\);2;/);
  assert.match(csv, /\r\n'-2;2;/);
});

test("números negativos e nomes comuns não mudam", () => {
  const csv = managementCsv([], [category("Standard")]);
  assert.match(csv, /\r\nStandard;2;50,00;300,00;150,00;-10,00\r\n$/);
});
