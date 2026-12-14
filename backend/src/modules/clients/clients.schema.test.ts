import assert from "node:assert/strict";
import test from "node:test";
import { clientBodySchema, updateClientBodySchema } from "./clients.schema.js";

const minimum = { fullName: "Maria Silva", fone: "(48) 99999-8888" };

test("cadastro inicial exige somente nome e telefone", () => {
  const client = clientBodySchema.parse(minimum);
  assert.equal(client.cpf, "");
  assert.equal(client.email, "");
  assert.equal(clientBodySchema.safeParse({ ...minimum, cpf: "", email: "" }).success, true);
});

test("dados opcionais informados continuam sendo validados", () => {
  assert.equal(clientBodySchema.safeParse({ ...minimum, cpf: "11111111111" }).success, false);
  assert.equal(clientBodySchema.safeParse({ ...minimum, cpf: "abc" }).success, false);
  assert.equal(clientBodySchema.safeParse({ ...minimum, email: "invalido" }).success, false);
  assert.equal(clientBodySchema.safeParse({ ...minimum, cpf: "111.444.777-35", email: "maria@example.test" }).success, true);
});

test("nome e telefone vazios ou ausentes não permitem cadastro", () => {
  for (const invalid of [
    { fone: minimum.fone }, { fullName: minimum.fullName },
    { ...minimum, fullName: "   " }, { ...minimum, fone: "        " },
  ]) assert.equal(clientBodySchema.safeParse(invalid).success, false);
});

test("edição permite completar cadastro ou manter CPF omitido", () => {
  const partial = updateClientBodySchema.parse(minimum);
  assert.equal(partial.cpf, undefined);
  assert.equal(partial.email, "");
  assert.equal(updateClientBodySchema.safeParse({ ...minimum, cpf: "", email: "" }).success, true);
  assert.equal(updateClientBodySchema.safeParse({ ...minimum, cpf: "11144477735", email: "maria@example.test" }).success, true);
});

test("endereço, cidade e UF são opcionais e a UF sai em maiúsculas", () => {
  const client = clientBodySchema.parse({ ...minimum, address: " Rua das Flores, 10 ", city: "Curitiba", state: "pr", profession: " Professora " });
  assert.equal(client.address, "Rua das Flores, 10");
  assert.equal(client.city, "Curitiba");
  assert.equal(client.state, "PR");
  assert.equal(client.profession, "Professora");
  const empty = clientBodySchema.parse({ ...minimum, address: "", city: "", state: "" });
  assert.deepEqual([empty.address, empty.city, empty.state], ["", "", ""]);
  const omitted = clientBodySchema.parse(minimum);
  assert.deepEqual([omitted.address, omitted.city, omitted.state, omitted.profession], ["", "", "", ""]);
});

test("UF com mais de duas letras é recusada com mensagem clara", () => {
  for (const state of ["Paraná", "P", "P1", "PRR"]) {
    const result = clientBodySchema.safeParse({ ...minimum, state });
    assert.equal(result.success, false, state);
    assert.deepEqual(result.error?.flatten().fieldErrors.state, ["UF deve ter duas letras."]);
  }
  assert.equal(clientBodySchema.safeParse({ ...minimum, address: "x".repeat(201) }).success, false);
  assert.equal(clientBodySchema.safeParse({ ...minimum, city: "x".repeat(101) }).success, false);
  assert.equal(clientBodySchema.safeParse({ ...minimum, profession: "x".repeat(101) }).success, false);
});

test("edição sem endereço não apaga o endereço salvo", () => {
  const partial = updateClientBodySchema.parse(minimum);
  assert.equal(partial.address, undefined);
  assert.equal(partial.city, undefined);
  assert.equal(partial.state, undefined);
  assert.equal(partial.profession, undefined);
  assert.equal(updateClientBodySchema.parse({ ...minimum, state: "sc" }).state, "SC");
  assert.equal(updateClientBodySchema.safeParse({ ...minimum, state: "Paraná" }).success, false);
});

test("CEP é opcional, aceita máscara e sai só com dígitos; fora do Brasil tem país", () => {
  const client = clientBodySchema.parse({ ...minimum, cep: "88010-001", neighborhood: " Centro " });
  assert.deepEqual([client.cep, client.neighborhood, client.livesAbroad, client.country], ["88010001", "Centro", false, ""]);
  assert.equal(clientBodySchema.parse(minimum).cep, "");
  for (const cep of ["8801000", "88010-0011", "abcde-fgh"]) {
    assert.equal(clientBodySchema.safeParse({ ...minimum, cep }).success, false, cep);
  }
  const abroad = clientBodySchema.parse({ ...minimum, livesAbroad: true, country: " Argentina " });
  assert.deepEqual([abroad.livesAbroad, abroad.country], [true, "Argentina"]);
  const update = updateClientBodySchema.parse(minimum);
  assert.deepEqual([update.cep, update.livesAbroad, update.country], [undefined, undefined, undefined]);
});
