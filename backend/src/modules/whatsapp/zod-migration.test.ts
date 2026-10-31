import assert from "node:assert/strict";
import test from "node:test";
import { knowledgeUpdateSchema, quickReplyUseSchema } from "./quick-replies.contract.js";

test("edição da base mantém a proteção contra credenciais após extensão do schema", () => {
  const input = { key: "cafe", title: "Café", value: "Das 7h às 10h", version: 1 };
  assert.equal(knowledgeUpdateSchema.safeParse(input).success, true);
  assert.equal(knowledgeUpdateSchema.safeParse({ ...input, value: "password=segredo" }).success, false);
  assert.equal(knowledgeUpdateSchema.safeParse({ ...input, version: 0 }).success, false);
});

test("preenchimentos continuam parciais e rejeitam chaves desconhecidas", () => {
  const input = { expansionId: "11111111-1111-4111-8111-111111111111" };
  assert.deepEqual(quickReplyUseSchema.parse(input).fillings, {});
  assert.deepEqual(quickReplyUseSchema.parse({ ...input, fillings: { nome: "Ana" } }).fillings, { nome: "Ana" });
  assert.equal(quickReplyUseSchema.safeParse({ ...input, fillings: { password: "segredo" } }).success, false);
});
