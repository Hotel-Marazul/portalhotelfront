import assert from "node:assert/strict";
import test from "node:test";
import { renderStatementPdf, termText, toWinAnsi } from "./statement.pdf.js";
import { formatCpf, statementContentHash, type StatementData } from "./statement.service.js";

function sample(overrides: Partial<StatementData> = {}): StatementData {
  return {
    reservationId: "aaaaaaaa-0000-4000-8000-000000000002",
    reservationCode: "AAAAAAAA",
    status: "EmAndamento",
    holder: { name: "Mariana Exemplo Souza", cpf: "123.456.789-09", phone: "(51) 99999-0000", phoneE164: "+5551999990000" },
    companions: ["Carlos Exemplo Souza"],
    room: { label: "103", category: "Luxo" },
    checkInDate: "2026-12-16T17:00:00.000Z",
    checkOutDate: "2026-12-21T15:00:00.000Z",
    nights: 5,
    dailyTotal: 2500,
    consumptions: [{ id: "c1", createdAt: "2026-12-17T19:30:00.000Z", itemName: "Coca-Cola lata 350 ml", quantity: 2, unitPrice: 7, amount: 14 }],
    consumptionsTotal: 14,
    payments: [{ createdAt: "2026-12-16T17:40:00.000Z", stage: "CheckIn", method: "Pix", amount: 2500, reversal: false }],
    paidTotal: 2500,
    balanceDue: 14,
    term: { kind: "blank" },
    ...overrides
  };
}

test("toWinAnsi troca o que a Helvetica não desenha", () => {
  assert.equal(toWinAnsi("João Ñandú − Ševčík"), "João Ñandú - Ševcík");
  assert.equal(toWinAnsi("Łukasz Ő 李"), "?ukasz O ?");
  assert.equal(toWinAnsi("Conceição · R$ 10,00 — ok"), "Conceição · R$ 10,00 — ok");
});

test("CPF formatado só com 11 dígitos", () => {
  assert.equal(formatCpf("12345678909"), "123.456.789-09");
  assert.equal(formatCpf("123.456.789-09"), "123.456.789-09");
  assert.equal(formatCpf(null), "");
  assert.equal(formatCpf("123"), "");
});

test("o termo leva nome, CPF, quarto e total dos consumos", () => {
  const text = termText(sample());
  assert.match(text, /Mariana Exemplo Souza, CPF 123\.456\.789-09/);
  assert.match(text, /quarto 103/);
  assert.match(text, /R\$\s14,00/);
  assert.doesNotMatch(termText(sample({ holder: { ...sample().holder, cpf: "" } })), /CPF/);
});

test("PDF sai com nome fora do WinAnsi, sem logo e com muitos consumos", async () => {
  const many = Array.from({ length: 60 }, (_, index) => ({
    id: `c${index}`, createdAt: "2026-12-17T19:30:00.000Z", itemName: "Água mineral 500 ml", quantity: 1, unitPrice: 5, amount: 5
  }));
  const pdf = await renderStatementPdf(
    sample({ holder: { ...sample().holder, name: "Łukasz Őrs 李" }, consumptions: many, consumptionsTotal: 300 }),
    { logoPath: "/nao/existe.png" }
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length > 2000);
});

test("hash do conteúdo muda com o consumo e não com o termo", () => {
  const base = statementContentHash(sample());
  assert.equal(statementContentHash(sample({ term: { kind: "declined", reason: "saiu", declinedAt: "2026-12-21T10:00:00Z" } })), base);
  assert.notEqual(statementContentHash(sample({ consumptionsTotal: 15 })), base);
});
