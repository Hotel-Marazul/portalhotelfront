import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { signToolToken } from "../../src/modules/assistant/assistant.tool-token.js";
import { beginTurn, endTurn } from "../../src/modules/assistant/assistant.turns.js";
import { formatHotelDate } from "../../src/utils/reservation.js";

// add-reception-assistant-agent: consultas do agente e autorização delas.
test("consultas do agente: disponibilidade, movimento, busca e autorização", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  assert.ok(env.AGENTS_API_KEY, "AGENTS_API_KEY precisa estar definida para este teste.");
  await initializeDatabase();
  const userId = randomUUID();
  const simples = randomUUID(); const luxo = randomUUID();
  const r101 = randomUUID(); const r102 = randomUUID(); const r201 = randomUUID(); const r202 = randomUUID();
  const clientId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção', $2, 'fixture', 'receptionist')`, [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Maria Assistente Souza', '(48) 99999-0000', '')`, [clientId]);
  for (const [id, name] of [[simples, "Simples IA"], [luxo, "Super Luxo IA"]]) {
    await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)`, [id, name]);
  }
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES
    ($1, 9101, 'Simples IA', 2, 100, 'Disponível', $5), ($2, 9102, 'Simples IA', 2, 100, 'Disponível', $5),
    ($3, 9201, 'Super Luxo IA', 4, 100, 'Disponível', $6), ($4, 9202, 'Super Luxo IA', 4, 100, 'Manutenção', $6)`,
    [r101, r102, r201, r202, simples, luxo]);

  const server = await new Promise<Server>((resolve) => { const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener)); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const session = signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" });
  const api = async (path: string, body: unknown) => {
    const response = await fetch(`${base}/api${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const tool = async (path: string, body: unknown, token: string | null, key: string | null = env.AGENTS_API_KEY!) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (key) headers["x-api-key"] = key;
    const response = await fetch(`${base}/internal/assistant-tools${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  const mine = (labels: string[]) => labels.filter((label) => label.startsWith("92") || label.startsWith("91"));

  try {
    // 9101 ocupado (Pendente) de 05 a 07/01; 9201 ocupado só na noite de 06/01.
    for (const [roomId, checkIn, checkOut] of [[r101, "2040-01-05", "2040-01-07"], [r201, "2040-01-06", "2040-01-07"]]) {
      const created = await api("/reservations", { clientId, roomId, guests: [], checkInDate: checkIn, checkOutDate: checkOut, idempotencyKey: randomUUID(), notes: "Ligar 48 99999-1234 antes" });
      assert.equal(created.status, 201, JSON.stringify(created.body));
    }
    await pool.query(`UPDATE reservations SET status = 'Pendente' WHERE room_id = $1`, [r101]);

    const turnId = randomUUID();
    const turn = beginTurn({ id: turnId, userId, role: "receptionist", today: formatHotelDate(new Date()) });
    const token = signToolToken({ userId, role: "receptionist", turnId });

    // Uma noite: 05/01 → só 9102 e 9201 (9101 Pendente, 9202 em manutenção).
    const night = await tool("/availability", { checkIn: "2040-01-05" }, token);
    assert.equal(night.status, 200, JSON.stringify(night.body));
    assert.equal(night.body.checkOut, "2040-01-06");
    const freeLabels = (night.body.freeRooms as Array<{ rooms: string[] }>).flatMap((c) => c.rooms.map((r) => r.split(" ")[0]));
    assert.deepEqual(mine(freeLabels).sort(), ["9102", "9201"]);
    const card = turn.cards.at(-1) as any;
    assert.equal(card.kind, "availability");
    assert.ok(card.categories.some((c: any) => c.name === "Super Luxo IA" && c.rooms.some((r: any) => r.id === r201)));

    // 4 pessoas, 05 a 07/01: nenhum quarto o período todo; 9201 serve na noite de 05.
    const party = await tool("/availability", { checkIn: "2040-01-05", checkOut: "2040-01-07", guests: 4 }, token);
    assert.equal(party.status, 200);
    assert.equal(mine((party.body.freeRooms as any[]).flatMap((c) => c.rooms)).length, 0);
    const partial = (party.body.partiallyFree as any[]).find((p) => p.room === "9201");
    assert.deepEqual(partial?.freeNights, ["2040-01-05"]);

    // Movimento: entrada do 9101 em 05/01, sem dinheiro nem telefone para a IA.
    const day = await tool("/day", { date: "2040-01-05" }, token);
    assert.equal(day.status, 200);
    assert.ok((day.body.arrivals as any[]).some((a) => a.room === "9101" && a.guest === "Maria Assistente Souza"));

    // Busca: saldo só no cartão; a IA recebe só se há saldo e observação sem telefone.
    const search = await tool("/reservations/search", { name: "assistente souza" }, token);
    assert.equal(search.status, 200);
    const text = JSON.stringify(search.body);
    assert.ok(!text.includes("99999"), text);
    assert.ok(!/balanceDue|totalPrice|R\$/.test(text), text);
    assert.equal(search.body.reservations[0].hasBalanceDue, true);
    const searchCard = turn.cards.at(-1) as any;
    assert.equal(searchCard.kind, "reservations");
    assert.ok(searchCard.items[0].balanceDue > 0);

    // Cancelada não mostra saldo a pagar.
    await pool.query(`UPDATE reservations SET status = 'Cancelada' WHERE room_id = $1`, [r201]);
    const withCancelled = await tool("/reservations/search", { name: "assistente souza" }, token);
    const cancelledModel = (withCancelled.body.reservations as any[]).find((r) => r.status === "Cancelada");
    assert.ok(cancelledModel && !("hasBalanceDue" in cancelledModel), JSON.stringify(withCancelled.body));
    const cancelledCard = (turn.cards.at(-1) as any).items.find((item: any) => item.status === "Cancelada");
    assert.equal(cancelledCard.balanceDue, undefined);

    // Sem reserva aberta, a ferramenta diz isso.
    assert.equal((await tool("/reservations/open", {}, token)).body.open, false);

    endTurn(turnId);

    // Entrada inválida e período longo demais (outra pergunta).
    const second = randomUUID();
    beginTurn({ id: second, userId, role: "receptionist", today: formatHotelDate(new Date()) });
    const secondToken = signToolToken({ userId, role: "receptionist", turnId: second });
    assert.equal((await tool("/availability", { checkIn: "05/01/2040" }, secondToken)).status, 400);
    assert.equal((await tool("/availability", { checkIn: "2040-01-01", checkOut: "2040-03-01" }, secondToken)).status, 400);
    endTurn(second);

    // Pergunta encerrada: o token, ainda dentro dos 2 minutos, deixa de servir.
    assert.equal((await tool("/day", { date: "2040-01-05" }, token)).status, 401);
    beginTurn({ id: turnId, userId, role: "receptionist", today: formatHotelDate(new Date()) });

    // Autorização: sem chave, chave errada, token de sessão, escopo errado, vencido.
    assert.equal((await tool("/day", { date: "2040-01-05" }, token, null)).status, 401);
    assert.equal((await tool("/day", { date: "2040-01-05" }, token, "x".repeat(40))).status, 401);
    assert.equal((await tool("/day", { date: "2040-01-05" }, session)).status, 401);
    const wrongScope = jwt.sign({ sub: userId, role: "receptionist", scope: "assistant:write" }, env.JWT_SECRET, { audience: "assistant-tools", jwtid: turnId, expiresIn: 60 });
    assert.equal((await tool("/day", { date: "2040-01-05" }, wrongScope)).status, 401);
    const expired = jwt.sign({ sub: userId, role: "receptionist", scope: "assistant:read", exp: Math.floor(Date.now() / 1000) - 10 }, env.JWT_SECRET, { audience: "assistant-tools", jwtid: turnId });
    assert.equal((await tool("/day", { date: "2040-01-05" }, expired)).status, 401);
    // Outro usuário com o mesmo jti não usa a pergunta alheia.
    assert.equal((await tool("/day", { date: "2040-01-05" }, signToolToken({ userId: randomUUID(), role: "receptionist", turnId }))).status, 401);

    // O token das ferramentas não vale como sessão na API.
    const asSession = await fetch(`${base}/api/User/me`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(asSession.status, 401);

    // Limite por pergunta: 6 consultas.
    for (let index = 0; index < 6; index += 1) assert.equal((await tool("/day", { date: "2040-01-05" }, token)).status, 200);
    assert.equal((await tool("/day", { date: "2040-01-05" }, token)).status, 429);
    endTurn(turnId);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
