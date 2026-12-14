import assert from "node:assert/strict";
import test from "node:test";
import { clearCepCache, lookupCep } from "./cep.service.js";

type Reply = { status: number; body?: unknown } | Error;
function fakeFetch(replies: Record<string, Reply>) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const reply = Object.entries(replies).find(([host]) => url.includes(host))?.[1];
    if (!reply || reply instanceof Error) throw reply ?? new Error("sem rede");
    return { ok: reply.status === 200, status: reply.status, json: async () => reply.body };
  };
  return { fetcher, calls };
}

const viacep = { cep: "88010-001", logradouro: "Rua Felipe Schmidt", bairro: "Centro", localidade: "Florianópolis", uf: "SC" };

test("ViaCEP preenche rua, bairro, cidade e UF; o resultado fica em cache", async () => {
  clearCepCache();
  const { fetcher, calls } = fakeFetch({ viacep: { status: 200, body: viacep } });
  const result = await lookupCep("88010-001", fetcher);
  assert.deepEqual(result, { status: "found", address: { cep: "88010001", street: "Rua Felipe Schmidt", neighborhood: "Centro", city: "Florianópolis", state: "SC" } });
  await lookupCep("88010001", fetcher);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^https:\/\/viacep\.com\.br\/ws\/88010001\/json\/$/);
});

test("ViaCEP fora do ar: BrasilAPI responde", async () => {
  clearCepCache();
  const { fetcher, calls } = fakeFetch({
    viacep: new Error("timeout"),
    brasilapi: { status: 200, body: { cep: "88010001", street: "Rua Felipe Schmidt", neighborhood: "Centro", city: "Florianópolis", state: "SC" } }
  });
  const result = await lookupCep("88010001", fetcher);
  assert.equal(result.status, "found");
  assert.equal(calls.length, 2);
  assert.match(calls[1], /^https:\/\/brasilapi\.com\.br\/api\/cep\/v2\/88010001$/);
});

test("CEP que não existe e os dois fora do ar são casos diferentes", async () => {
  clearCepCache();
  assert.deepEqual(await lookupCep("99999999", fakeFetch({ viacep: { status: 200, body: { erro: "true" } }, brasilapi: { status: 404 } }).fetcher), { status: "not_found" });
  assert.deepEqual(await lookupCep("99999998", fakeFetch({ viacep: { status: 502 }, brasilapi: new Error("x") }).fetcher), { status: "unavailable" });
  assert.deepEqual(await lookupCep("123", fakeFetch({}).fetcher), { status: "not_found" });
});

test("texto externo é cortado e UF inválida vira vazia", async () => {
  clearCepCache();
  const long = "x".repeat(500);
  const result = await lookupCep("88010002", fakeFetch({ viacep: { status: 200, body: { logradouro: long, bairro: long, localidade: "Cidade", uf: "<b>" } } }).fetcher);
  assert.equal(result.status, "found");
  if (result.status !== "found") return;
  assert.equal(result.address.street.length, 200);
  assert.equal(result.address.neighborhood.length, 100);
  assert.equal(result.address.state, "");
});

test("falha do provedor vai para o log com provedor e motivo, sem o CEP", async (t) => {
  clearCepCache();
  const lines: string[] = [];
  t.mock.method(console, "warn", (line: string) => { lines.push(line); });
  const timeout = Object.assign(new Error("timeout"), { name: "TimeoutError" });
  await lookupCep("88010003", fakeFetch({ viacep: timeout, brasilapi: { status: 502 } }).fetcher);
  assert.deepEqual(lines.map((line) => JSON.parse(line)), [
    { event: "cep_provider_failed", provider: "viacep.com.br", reason: "TimeoutError" },
    { event: "cep_provider_failed", provider: "brasilapi.com.br", reason: "http_502" }
  ]);
  assert.ok(lines.every((line) => !line.includes("88010003")));
});
