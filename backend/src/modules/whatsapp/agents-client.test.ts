import assert from "node:assert/strict";
import test from "node:test";
import { env } from "../../config/env.js";
import { pool } from "../../db/client.js";
import { triageWithAgents, type TriageAgentMessage } from "./agents-client.js";

test("mantém compatibilidade com o contrato anterior durante o reinício dos agentes", async (t) => {
  const previous = { enabled: env.WHATSAPP_AI_ENABLED, url: env.AGENTS_API_URL, key: env.AGENTS_API_KEY };
  env.WHATSAPP_AI_ENABLED = true;
  env.AGENTS_API_URL = "http://agents.invalid";
  env.AGENTS_API_KEY = "local-test-key-not-a-real-secret-000000";
  let usage = 0;
  t.mock.method(pool, "query", async () => { usage += 1; return { rows: [{ calls: 1 }] }; });
  const payloads: Array<{ messages: TriageAgentMessage[] }> = [];
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    payloads.push(JSON.parse(String(init.body)));
    if (payloads.length === 1) {
      return new Response(JSON.stringify({ detail: [{
        type: "too_long", loc: ["body", "messages"], ctx: { max_length: 20 }
      }] }), { status: 422 });
    }
    return new Response(JSON.stringify({
      intent: "reserva_nova", checkIn: null, checkOut: null,
      adults: 2, childrenAges: [], requests: [], missingFields: ["dates"],
      headline: "Pedido", markerText: "IA leu: pedido"
    }), { status: 200 });
  });
  try {
    const messages: TriageAgentMessage[] = Array.from({ length: 35 }, (_, index) => ({
      direction: "inbound", text: String(index), sentAt: "2026-10-24T13:36:00Z", media: null
    }));
    const reading = await triageWithAgents({
      hotelToday: "2026-10-31", timezone: "America/Sao_Paulo", guestFirstName: null,
      knownContext: { isSupplier: false, reservations: [] }, messages
    });
    assert.equal(reading.intent, "reserva_nova");
    assert.equal(payloads.length, 2);
    assert.deepEqual(payloads[0].messages, messages);
    assert.deepEqual(payloads[1].messages, messages.slice(-20));
    assert.equal(usage, 1);
  } finally {
    env.WHATSAPP_AI_ENABLED = previous.enabled;
    env.AGENTS_API_URL = previous.url;
    env.AGENTS_API_KEY = previous.key;
  }
});
