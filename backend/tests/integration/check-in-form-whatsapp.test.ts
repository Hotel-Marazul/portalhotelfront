import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type EvolutionCall = { path: string; body: Record<string, unknown> };
const calls: EvolutionCall[] = [];
let failEvolution = false;
let server: Server;
let evolution: Server;
let base: string;
let token: string;
const previous = { enabled: env.WHATSAPP_ENABLED, url: env.EVOLUTION_API_URL, key: env.EVOLUTION_API_KEY, instance: env.EVOLUTION_INSTANCE };

function listen(handler: Parameters<typeof createServer>[0]): Promise<Server> {
  return new Promise((resolve) => {
    const created = createServer(handler);
    created.listen(0, "127.0.0.1", () => resolve(created));
  });
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString() || "{}") as Record<string, unknown>;
}

test.before(async () => {
  await initializeDatabase();
  env.WHATSAPP_ENABLED = true;
  env.EVOLUTION_API_KEY = "e".repeat(16);
  env.EVOLUTION_INSTANCE = `ficha-${randomUUID()}`;
  evolution = await listen(async (req, res) => {
    calls.push({ path: req.url ?? "", body: await readBody(req) });
    if (failEvolution) {
      res.statusCode = 500;
      res.end();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ key: { id: `provider-${calls.length}-${randomUUID()}` } }));
  });
  const evolutionAddress = evolution.address();
  assert.ok(evolutionAddress && typeof evolutionAddress !== "string");
  env.EVOLUTION_API_URL = `http://127.0.0.1:${evolutionAddress.port}`;
  await pool.query(
    "INSERT INTO whatsapp_instances (id, name, connection_state, state_changed_at) VALUES ($1, $2, 'open', NOW())",
    [randomUUID(), env.EVOLUTION_INSTANCE]
  );

  const userId = randomUUID();
  const email = `ficha-zap-${userId}@example.test`;
  await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção Ficha', $2, 'test-only', 'receptionist')", [userId, email]);
  token = signAccessToken({ id: userId, email, role: "receptionist" });
  server = await listen(createApp());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}/api`;
});

test.after(async () => {
  env.WHATSAPP_ENABLED = previous.enabled;
  env.EVOLUTION_API_URL = previous.url;
  env.EVOLUTION_API_KEY = previous.key;
  env.EVOLUTION_INSTANCE = previous.instance;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => evolution.close(() => resolve()));
  await pool.end();
});

function api(path: string, method = "GET", body?: unknown, auth = true) {
  return fetch(`${base}${path}`, {
    method,
    headers: { ...(auth ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

/** Espera o envio feito depois da resposta (sem await na rota). */
async function eventually<T>(read: () => Promise<T | null | undefined>, what: string): Promise<T> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`não aconteceu: ${what}`);
}

let roomNumber = 8500;
let phoneSeq = 0;

async function reservation(status: "Confirmada" | "EmAndamento") {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  const phone = `+55519877${String(10000 + phoneSeq++).padStart(5, "0")}`;
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Zap ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)", [roomId, roomNumber++, categoryId]);
  await pool.query(
    `INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164, cep, city, state)
     VALUES ($1, 'Paulo Ficha', $2, $3, '51 98770-0000', $4, '95555000', 'Capão da Canoa', 'RS')`,
    [clientId, String(10000000000 + Math.floor(Math.random() * 8e10)), `ficha-zap-${clientId}@example.test`, phone]
  );
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() - interval '1 hour', now() + interval '2 day', $4, 300)`,
    [reservationId, roomId, clientId, status]
  );
  return { reservationId, phone };
}

function signaturePng(): string {
  const width = 600, height = 200;
  const raw = Buffer.alloc((width * 3 + 1) * height, 0xff);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    if (y > 90 && y < 110) for (let x = 100; x < 500; x++) raw.fill(0x20, y * (width * 3 + 1) + 1 + x * 3, y * (width * 3 + 1) + 4 + x * 3);
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function requestLink(path: string, reservationId: string) {
  const response = await api(`/reservations/${reservationId}/${path}/signature-requests`, "POST");
  assert.equal(response.status, 201, await response.clone().text());
  const body = await response.json() as { url: string };
  return { url: body.url, token: /\/([A-Za-z0-9_-]{43})$/.exec(body.url)![1] };
}

const documentCallsTo = (phone: string) =>
  calls.filter((call) => call.path.startsWith("/message/sendMedia/") && call.body.number === phone.slice(1));

test("assinar a ficha manda o PDF assinado como mensagem automática", async () => {
  const { reservationId, phone } = await reservation("Confirmada");
  const { token: link } = await requestLink("check-in-form", reservationId);
  const signed = await api("/public/check-in-form/sign", "POST", { token: link, signature: signaturePng() }, false);
  assert.equal(signed.status, 200);

  const call = await eventually(async () => documentCallsTo(phone).at(-1), "documento da ficha");
  assert.equal(call.body.mediatype, "document");
  assert.match(String(call.body.fileName), /^ficha-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf$/);
  assert.match(String(call.body.caption), /^Ficha de entrada assinada no Hotel Marazul/);
  assert.equal(Buffer.from(String(call.body.media), "base64").subarray(0, 5).toString(), "%PDF-");
  const sent = await eventually(async () => (await pool.query<{ next_state: { status: string } }>(
    "SELECT next_state FROM reservation_events WHERE reservation_id = $1 AND action = 'check_in_form_whatsapp_sent'",
    [reservationId]
  )).rows[0], "evento de envio");
  assert.equal(sent.next_state.status, "sent");
  const message = (await pool.query<{ origin: string; automatic: boolean }>(
    `SELECT m.origin, m.automatic FROM whatsapp_messages m
     JOIN whatsapp_conversations c ON c.id = m.conversation_id JOIN whatsapp_contacts ct ON ct.id = c.contact_id
     WHERE ct.phone_e164 = $1 AND m.media_type = 'document' ORDER BY m.created_at DESC LIMIT 1`,
    [phone]
  )).rows[0];
  assert.deepEqual(message, { origin: "system", automatic: true });

  // Reenvio da ficha pela recepção.
  const again = await api(`/reservations/${reservationId}/check-in-form/whatsapp`, "POST");
  assert.deepEqual(await again.json(), { status: "sent" });
});

test("assinar o termo de consumos manda o extrato assinado", async () => {
  const { reservationId, phone } = await reservation("EmAndamento");
  const items = await (await api("/consumption-items")).json() as Array<{ id: string; name: string }>;
  const water = items.find((item) => item.name === "Água mineral 500 ml")!;
  assert.equal((await api(`/reservations/${reservationId}/consumptions`, "POST", { itemId: water.id, quantity: 1, idempotencyKey: randomUUID() })).status, 201);
  const { token: link } = await requestLink("statement", reservationId);
  const signed = await api("/public/statement-signature/sign", "POST", { token: link, signature: signaturePng() }, false);
  assert.equal(signed.status, 200);
  assert.ok(!("reservationId" in (await signed.json() as object)), "a página do hóspede não recebe o id da reserva");

  const call = await eventually(async () => documentCallsTo(phone).at(-1), "documento do extrato");
  assert.match(String(call.body.fileName), /^extrato-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf$/);
  await eventually(async () => (await pool.query(
    "SELECT 1 FROM reservation_events WHERE reservation_id = $1 AND action = 'statement_whatsapp_sent'", [reservationId]
  )).rowCount, "evento de envio do extrato");
});

test("reenvio do link: o pendente da reserva sai com o endereço do servidor; o de outra reserva dá 409", async () => {
  const a = await reservation("Confirmada");
  const b = await reservation("Confirmada");
  const linkA = await requestLink("check-in-form", a.reservationId);
  const linkB = await requestLink("check-in-form", b.reservationId);

  const before = calls.length;
  const resend = await api(`/reservations/${a.reservationId}/check-in-form/signature-link/whatsapp`, "POST", { url: linkA.url });
  assert.equal(resend.status, 200);
  assert.deepEqual(await resend.json(), { status: "sent" });
  assert.ok(String(calls.at(-1)!.body.text).includes(linkA.url));

  // Token certo num domínio qualquer: o texto sai com o endereço do hotel.
  const spoofed = await api(`/reservations/${a.reservationId}/check-in-form/signature-link/whatsapp`, "POST", { url: `https://golpe.example/ficha/${linkA.token}` });
  assert.equal(spoofed.status, 200);
  assert.ok(!String(calls.at(-1)!.body.text).includes("golpe.example"));
  assert.ok(String(calls.at(-1)!.body.text).includes(linkA.url));
  assert.equal(calls.length, before + 2);

  const crossed = await api(`/reservations/${a.reservationId}/check-in-form/signature-link/whatsapp`, "POST", { url: linkB.url });
  assert.equal(crossed.status, 409);
  const garbage = await api(`/reservations/${a.reservationId}/check-in-form/signature-link/whatsapp`, "POST", { url: "https://golpe.example/qualquer" });
  assert.equal(garbage.status, 409);
  // O link do termo não vale na rota da ficha, nem o contrário.
  assert.equal((await api(`/reservations/${a.reservationId}/statement/signature-link/whatsapp`, "POST", { url: linkA.url })).status, 409);
  assert.equal(calls.length, before + 2, "nada enviado nos recusados");

  // Link trocado por um novo pedido não pode mais ser reenviado.
  await requestLink("check-in-form", a.reservationId);
  assert.equal((await api(`/reservations/${a.reservationId}/check-in-form/signature-link/whatsapp`, "POST", { url: linkA.url })).status, 409);
});

test("Evolution fora do ar não desfaz a assinatura da ficha", async () => {
  const { reservationId } = await reservation("Confirmada");
  const { token: link } = await requestLink("check-in-form", reservationId);
  failEvolution = true;
  try {
    const signed = await api("/public/check-in-form/sign", "POST", { token: link, signature: signaturePng() }, false);
    assert.equal(signed.status, 200);
    await eventually(async () => (await pool.query(
      "SELECT 1 FROM reservation_events WHERE reservation_id = $1 AND action = 'check_in_form_whatsapp_failed'", [reservationId]
    )).rowCount, "evento de falha");
  } finally {
    failEvolution = false;
  }
  const state = await (await api(`/reservations/${reservationId}/check-in-form/signature`)).json() as { state: string };
  assert.equal(state.state, "signed");
});
