import assert from "node:assert/strict";
import test from "node:test";
import { buildClientSearch } from "./clients.search.js";

test("Gerente e Administrador buscam por parte do CPF", () => {
  for (const role of ["admin", "platform_admin"] as const) {
    assert.deepEqual(buildClientSearch("123.45", role), { text: "%123.45%", cpf: "%12345%", cpfMatch: "partial" });
  }
});

test("Recepção só encontra pelo CPF com os 11 dígitos", () => {
  assert.deepEqual(buildClientSearch("1234", "receptionist"), { text: "%1234%", cpf: "", cpfMatch: "exact" });
  assert.deepEqual(buildClientSearch("123.456.789-01", "receptionist"), { text: "%123.456.789-01%", cpf: "12345678901", cpfMatch: "exact" });
});

test("busca vazia ou que não é texto não filtra", () => {
  assert.deepEqual(buildClientSearch(undefined, "receptionist"), { text: "", cpf: "", cpfMatch: "exact" });
  assert.deepEqual(buildClientSearch("  ", "admin"), { text: "", cpf: "", cpfMatch: "partial" });
});

test("curingas do ILIKE são escapados", () => {
  assert.equal(buildClientSearch("50%_a", "admin").text, "%50\\%\\_a%");
});
