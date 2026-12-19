import assert from "node:assert/strict";
import test from "node:test";
import { buildClientSearch } from "./clients.search.js";

test("busca por parte do CPF", () => {
  assert.deepEqual(buildClientSearch("123.45"), { text: "%123.45%", cpf: "%12345%" });
  assert.deepEqual(buildClientSearch("123.456.789-01"), { text: "%123.456.789-01%", cpf: "%12345678901%" });
});

test("busca vazia ou que não é texto não filtra", () => {
  assert.deepEqual(buildClientSearch(undefined), { text: "", cpf: "" });
  assert.deepEqual(buildClientSearch("  "), { text: "", cpf: "" });
  assert.deepEqual(buildClientSearch("Ana"), { text: "%Ana%", cpf: "" });
});

test("curingas do ILIKE são escapados", () => {
  assert.equal(buildClientSearch("50%_a").text, "%50\\%\\_a%");
});
