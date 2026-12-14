import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

// Ponta a ponta sem IA: um agents falso usa o token recebido para chamar a consulta real,
// e a resposta do balão traz o cartão montado pelo backend.
test("balão: agente consulta disponibilidade e a resposta traz o cartão com o atalho", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  assert.ok(env.AGENTS_API_KEY);
  await initializeDatabase();
  const userId = randomUUID(); const categoryId = randomUUID(); const roomId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção', $2, 'fixture', 'receptionist')`, [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, 'Chat IA', 100, 100, 100)`, [categoryId]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, 9301, 'Chat IA', 2, 100, 'Disponível', $2)`, [roomId, categoryId]);

  const backend = await new Promise<Server>((resolve) => { const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener)); });
  const backendAddress = backend.address();
  assert.ok(backendAddress && typeof backendAddress !== "string");
  const received: Array<Record<string, unknown>> = [];
  let agentReply: (body: Record<string, unknown>) => Promise<unknown> = async (body) => {
    const tool = await fetch(`http://127.0.0.1:${backendAddress.port}/internal/assistant-tools/availability`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${body.toolToken}`, "x-api-key": env.AGENTS_API_KEY! },
      body: JSON.stringify({ checkIn: "2041-01-05" })
    });
    assert.equal(tool.status, 200);
    return { answer: "Na noite de 05/01/2041 o 9301 está livre.", tools: ["check_availability"] };
  };
  const agents = await new Promise<Server>((resolve) => {
    const listener = createServer(async (req, res) => {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw) as Record<string, unknown>;
      received.push(body);
      if (req.url !== "/assistant/chat" || req.headers["x-api-key"] !== env.AGENTS_API_KEY) { res.writeHead(401).end(); return; }
      try { const reply = await agentReply(body); res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(reply)); }
      catch { res.writeHead(500).end(); }
    }).listen(0, "127.0.0.1", () => resolve(listener));
  });
  const agentsAddress = agents.address();
  assert.ok(agentsAddress && typeof agentsAddress !== "string");
  const previous = { enabled: env.ASSISTANT_ENABLED, url: env.AGENTS_API_URL };
  env.ASSISTANT_ENABLED = true;
  env.AGENTS_API_URL = `http://127.0.0.1:${agentsAddress.port}`;

  const ask = async (message: string) => {
    const response = await fetch(`http://127.0.0.1:${backendAddress.port}/api/assistant/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}` },
      body: JSON.stringify({ requestId: randomUUID(), message, context: { screen: "dashboard", revision: "1", filters: {} } })
    });
    return { status: response.status, body: await response.json() as Record<string, any> };
  };

  try {
    const reply = await ask("quais quartos tenho livres dia 5 de janeiro de 2041?");
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    assert.equal(reply.body.answer, "Na noite de 05/01/2041 o 9301 está livre.");
    const [card] = reply.body.cards;
    assert.equal(card.kind, "availability");
    assert.equal(card.checkOut, "2041-01-06");
    assert.ok(card.categories.some((c: any) => c.name === "Chat IA" && c.rooms.some((r: any) => r.id === roomId && r.label === "9301")));
    assert.equal(received[0].question, "quais quartos tenho livres dia 5 de janeiro de 2041?");
    assert.equal(received[0].hasOpenReservation, false);

    // Depois da resposta, o mesmo token não consulta mais nada.
    const reuse = await fetch(`http://127.0.0.1:${backendAddress.port}/internal/assistant-tools/day`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${received[0].toolToken}`, "x-api-key": env.AGENTS_API_KEY! },
      body: JSON.stringify({ date: "2041-01-05" })
    });
    assert.equal(reuse.status, 401);

    // Falhas: mensagem clara para a recepção e o motivo no log, sem a pergunta.
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(" ")); };
    try {
      agentReply = async () => { throw new Error("IA fora"); };
      const failed = await ask("quem chega hoje?");
      assert.equal(failed.status, 502);
      assert.equal(failed.body.message, "Não foi possível consultar o assistente agora.");
      agentReply = async () => ({ answer: "O 9301 sai por R$ 300.", tools: [] });
      assert.equal((await ask("quanto custa?")).status, 502);
      env.AGENTS_API_URL = "http://127.0.0.1:9";
      assert.equal((await ask("quem sai hoje?")).status, 502);
    } finally { console.warn = originalWarn; }
    const turns = warnings.filter((line) => line.includes('"assistant_turn"')).map((line) => JSON.parse(line));
    assert.deepEqual(turns.map((turn) => turn.reason), ["agents_http_500", "money_in_answer", "agents_unreachable"]);
    assert.ok(!warnings.join("\n").includes("quem chega hoje"));
  } finally {
    env.ASSISTANT_ENABLED = previous.enabled; env.AGENTS_API_URL = previous.url;
    await new Promise<void>((resolve) => agents.close(() => resolve()));
    await new Promise<void>((resolve) => backend.close(() => resolve()));
    await pool.end();
  }
});
