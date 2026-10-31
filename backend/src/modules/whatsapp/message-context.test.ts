import assert from "node:assert/strict";
import test from "node:test";
import type { TriageAgentMessage } from "./agents-client.js";
import { selectAiConversationMessages } from "./message-context.js";

const message = (text: string, direction: TriageAgentMessage["direction"] = "inbound"): TriageAgentMessage => ({
  direction, text, sentAt: "2026-10-24T13:36:00Z", media: null
});

test("preserva proposta e confirmação anteriores às últimas 20 mensagens", () => {
  const conversation = [
    message("Dia 31 até dia 4 ou 5?"),
    message("Para fechar 5 diárias seria do dia 31/12 até 5/1.", "outbound"),
    message("Pode ser?", "outbound"),
    message("Sim, pode ser!"),
    ...Array.from({ length: 30 }, (_, index) => message(`Detalhe da hospedagem ${index}`)),
    message("Obrigada")
  ];
  assert.deepEqual(selectAiConversationMessages([...conversation].reverse()), conversation);
});

test("limita o histórico a 100 mensagens recentes sem modificar a entrada", () => {
  const newestFirst = Array.from({ length: 105 }, (_, index) => message(String(index)));
  const before = structuredClone(newestFirst);
  const selected = selectAiConversationMessages(newestFirst);
  assert.equal(selected.length, 100);
  assert.equal(selected[0].text, "99");
  assert.equal(selected.at(-1)?.text, "0");
  assert.deepEqual(newestFirst, before);
});

test("mantém um trecho contínuo dentro de 8000 caracteres", () => {
  const newestFirst = [
    message("x".repeat(2000)), message("y".repeat(2000)), message("z".repeat(2000)),
    message("a".repeat(1990)), message("b".repeat(20)), message("Pode ser?")
  ];
  const selected = selectAiConversationMessages(newestFirst);
  assert.equal(selected.length, 4);
  assert.equal(selected.reduce((sum, item) => sum + item.text.length, 0), 7990);
  assert.ok(!selected.some(item => item.text === "Pode ser?"));
});

test("sinaliza corte em mensagens que excedem o limite individual", () => {
  const selected = selectAiConversationMessages([message("x".repeat(2500))]);
  assert.equal(selected[0].text.length, 2000);
  assert.ok(selected[0].text.endsWith("…"));
});

test("omite identificadores e instruções bancárias sem alterar datas da proposta", () => {
  const selected = selectAiConversationMessages([
    message("CHAVE PIX\ncontato@example.invalid\nAgência 1234, conta 9876"),
    message("CPF 123.456.789-01; estadia de 31/12 até 5/1"),
    message("CNPJ 12.345.678/0001-99"),
    message("12345678901")
  ]);
  const text = selected.map(item => item.text).join("\n");
  assert.ok(!text.includes("123.456.789-01"));
  assert.ok(!text.includes("12345678901"));
  assert.ok(!text.includes("12.345.678/0001-99"));
  assert.ok(!text.includes("example.invalid"));
  assert.ok(!text.includes("9876"));
  assert.ok(text.includes("31/12 até 5/1"));
  assert.equal(selected.at(-1)?.text, "[Dados de pagamento omitidos]");
});
