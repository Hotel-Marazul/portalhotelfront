import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { ingestWebhookPayload } from "../../src/modules/whatsapp/ingestion.service.js";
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
  env.EVOLUTION_INSTANCE = `extrato-${randomUUID()}`;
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
  const email = `extrato-zap-${userId}@example.test`;
  await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção Zap', $2, 'test-only', 'receptionist')", [userId, email]);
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

function api(path: string, method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

let roomNumber = 8000;

async function hostedWithConsumption(phoneE164: string | null) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Zap ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)", [roomId, roomNumber++, categoryId]);
  await pool.query(
    "INSERT INTO clients (id, full_name, email, fone, fone_e164) VALUES ($1, 'Paulo Zap', $2, '51 99999-0001', $3)",
    [clientId, `zap-${clientId}@example.test`, phoneE164]
  );
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() - interval '1 day', now() + interval '1 day', 'EmAndamento', 300)`,
    [reservationId, roomId, clientId]
  );
  const items = await (await api("/consumption-items")).json() as Array<{ id: string; name: string }>;
  const water = items.find((item) => item.name === "Água mineral 500 ml")!;
  assert.equal((await api(`/reservations/${reservationId}/consumptions`, "POST", { itemId: water.id, quantity: 2, idempotencyKey: randomUUID() })).status, 201);
  return { reservationId, clientId };
}

test("link e extrato pelo WhatsApp entram como automáticos e não respondem a conversa", async () => {
  const phone = "+5551988776655";
  const { reservationId } = await hostedWithConsumption(phone);
  // O hóspede perguntou algo e a conversa aguarda a recepção.
  const contactId = randomUUID(), conversationId = randomUUID();
  await pool.query("INSERT INTO whatsapp_contacts (id, remote_jid, phone_e164, push_name) VALUES ($1, $2, $3, 'Paulo')", [contactId, `${phone.slice(1)}@s.whatsapp.net`, phone]);
  await pool.query(
    "INSERT INTO whatsapp_conversations (id, contact_id, awaiting_since, unread_count, last_message_at) VALUES ($1, $2, now() - interval '5 minutes', 1, now() - interval '5 minutes')",
    [conversationId, contactId]
  );

  const request = await api(`/reservations/${reservationId}/statement/signature-requests`, "POST");
  assert.equal(request.status, 201);
  const body = await request.json() as { url: string; whatsapp: { status: string } };
  assert.equal(body.whatsapp.status, "sent");
  const linkCall = calls.at(-1)!;
  assert.equal(linkCall.path, `/message/sendText/${encodeURIComponent(env.EVOLUTION_INSTANCE)}`);
  assert.equal(linkCall.body.number, phone.slice(1));
  assert.ok(String(linkCall.body.text).includes(body.url));

  const linkRow = (await pool.query<{ origin: string; automatic: boolean; status: string; provider_message_id: string; body: string }>(
    "SELECT origin, automatic, status, provider_message_id, body FROM whatsapp_messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 1",
    [conversationId]
  )).rows[0];
  assert.deepEqual([linkRow.origin, linkRow.automatic, linkRow.status], ["system", true, "sent"]);

  // O eco chega depois com o mesmo id: não duplica e a conversa continua aguardando.
  await ingestWebhookPayload({
    event: "messages.upsert",
    instance: env.EVOLUTION_INSTANCE,
    data: { key: { remoteJid: `${phone.slice(1)}@s.whatsapp.net`, fromMe: true, id: linkRow.provider_message_id }, message: { conversation: linkRow.body }, messageTimestamp: Math.floor(Date.now() / 1000) }
  }, env.EVOLUTION_INSTANCE);
  // Eco que chega antes do id do provedor: casa com a pendente pelo corpo e herda a marca automática.
  await pool.query(
    `INSERT INTO whatsapp_messages (id, conversation_id, direction, origin, body, status, sent_at, automatic)
     VALUES ($1, $2, 'outbound', 'system', 'Extrato pendente', 'sending', now(), TRUE)`,
    [randomUUID(), conversationId]
  );
  await ingestWebhookPayload({
    event: "messages.upsert",
    instance: env.EVOLUTION_INSTANCE,
    data: { key: { remoteJid: `${phone.slice(1)}@s.whatsapp.net`, fromMe: true, id: `early-${randomUUID()}` }, message: { conversation: "Extrato pendente" }, messageTimestamp: Math.floor(Date.now() / 1000) }
  }, env.EVOLUTION_INSTANCE);

  const document = await api(`/reservations/${reservationId}/statement/whatsapp`, "POST");
  assert.equal(document.status, 200);
  assert.deepEqual(await document.json(), { status: "sent" });
  const documentCall = calls.at(-1)!;
  assert.equal(documentCall.path, `/message/sendMedia/${encodeURIComponent(env.EVOLUTION_INSTANCE)}`);
  assert.equal(documentCall.body.mediatype, "document");
  assert.equal(documentCall.body.mimetype, "application/pdf");
  assert.match(String(documentCall.body.fileName), /^extrato-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf$/);
  assert.equal(Buffer.from(String(documentCall.body.media), "base64").subarray(0, 5).toString(), "%PDF-");

  const messages = (await pool.query<{ origin: string; automatic: boolean; media_type: string; status: string }>(
    "SELECT origin, automatic, media_type, status FROM whatsapp_messages WHERE conversation_id = $1 AND direction = 'outbound' ORDER BY created_at",
    [conversationId]
  )).rows;
  assert.equal(messages.length, 3, "link, eco antecipado e documento, sem duplicar");
  assert.ok(messages.every((message) => message.origin === "system" && message.automatic && message.status === "sent"));
  assert.equal(messages.at(-1)!.media_type, "document");
  const conversation = (await pool.query<{ awaiting_since: Date | null; unread_count: number }>(
    "SELECT awaiting_since, unread_count FROM whatsapp_conversations WHERE id = $1", [conversationId]
  )).rows[0];
  assert.ok(conversation.awaiting_since, "continua aguardando a recepção");
  assert.equal(conversation.unread_count, 1);

  const events = (await pool.query<{ action: string }>("SELECT action FROM reservation_events WHERE reservation_id = $1", [reservationId])).rows.map((row) => row.action);
  assert.ok(events.includes("signature_link_whatsapp_sent") && events.includes("statement_whatsapp_sent"));

  // Mensagem do sistema não é reenviável pela central.
  const failedSystem = randomUUID();
  await pool.query(
    "INSERT INTO whatsapp_messages (id, conversation_id, direction, origin, body, status, sent_at, automatic) VALUES ($1, $2, 'outbound', 'system', 'x', 'failed', now(), TRUE)",
    [failedSystem, conversationId]
  );
  assert.equal((await api(`/whatsapp/messages/${failedSystem}/retry`, "POST")).status === 200, false);
});

test("sem telefone, WhatsApp desligado ou Evolution fora do ar: avisa e registra", async () => {
  const noPhone = await hostedWithConsumption(null);
  const skipped = await (await api(`/reservations/${noPhone.reservationId}/statement/whatsapp`, "POST")).json() as { status: string; reason: string };
  assert.deepEqual(skipped, { status: "skipped", reason: "O cliente não tem telefone no cadastro." });
  const linkWithoutPhone = await (await api(`/reservations/${noPhone.reservationId}/statement/signature-requests`, "POST")).json() as { url: string; whatsapp: { status: string } };
  assert.ok(linkWithoutPhone.url, "o QR code funciona sem WhatsApp");
  assert.equal(linkWithoutPhone.whatsapp.status, "skipped");

  const { reservationId } = await hostedWithConsumption("+5551988770000");
  env.WHATSAPP_ENABLED = false;
  try {
    const disabled = await (await api(`/reservations/${reservationId}/statement/whatsapp`, "POST")).json() as { status: string };
    assert.equal(disabled.status, "skipped");
  } finally {
    env.WHATSAPP_ENABLED = true;
  }

  failEvolution = true;
  try {
    const failed = await (await api(`/reservations/${reservationId}/statement/whatsapp`, "POST")).json() as { status: string };
    assert.equal(failed.status, "failed");
  } finally {
    failEvolution = false;
  }
  const row = (await pool.query<{ status: string; failure_reason: string }>(
    `SELECT m.status, m.failure_reason FROM whatsapp_messages m
     JOIN whatsapp_conversations c ON c.id = m.conversation_id
     JOIN whatsapp_contacts ct ON ct.id = c.contact_id
     WHERE ct.phone_e164 = '+5551988770000' ORDER BY m.created_at DESC LIMIT 1`
  )).rows[0];
  assert.deepEqual(row, { status: "failed", failure_reason: "evolution_5xx" });
  const events = (await pool.query<{ action: string; reason: string | null }>(
    "SELECT action, reason FROM reservation_events WHERE reservation_id = $1 AND action LIKE 'statement_whatsapp%' ORDER BY created_at", [reservationId]
  )).rows;
  assert.deepEqual(events.map((event) => event.action), ["statement_whatsapp_failed", "statement_whatsapp_failed"]);
  assert.equal(events[1].reason, "O WhatsApp não aceitou o envio. Tente de novo.");
});

test("check-out manda o extrato final; com a Evolution fora do ar conclui e o reenvio funciona", async () => {
  async function checkOut(reservationId: string) {
    const detail = await (await api(`/reservations/${reservationId}`)).json() as { version: number };
    return api(`/reservations/${reservationId}/transitions`, "POST", {
      targetStatus: "Concluída", version: detail.version, idempotencyKey: randomUUID(),
      consumptionsSignatureWaiver: { reason: "teste do envio no check-out" }
    });
  }

  const sent = await hostedWithConsumption("+5551988771111");
  const before = calls.length;
  const done = await checkOut(sent.reservationId);
  assert.equal(done.status, 200);
  const doneBody = await done.json() as { status: string; statementDelivery: { status: string } };
  assert.deepEqual([doneBody.status, doneBody.statementDelivery.status], ["Concluída", "sent"]);
  assert.ok(calls.slice(before).some((call) => call.body.mediatype === "document"), "o PDF saiu pela Evolution");

  const down = await hostedWithConsumption("+5551988772222");
  failEvolution = true;
  let downBody: { status: string; statementDelivery: { status: string; reason: string } };
  try {
    const response = await checkOut(down.reservationId);
    assert.equal(response.status, 200);
    downBody = await response.json() as typeof downBody;
  } finally {
    failEvolution = false;
  }
  assert.deepEqual([downBody.status, downBody.statementDelivery.status], ["Concluída", "failed"]);
  assert.equal(downBody.statementDelivery.reason, "O WhatsApp não aceitou o envio. Tente de novo.");
  const resent = await (await api(`/reservations/${down.reservationId}/statement/whatsapp`, "POST")).json() as { status: string };
  assert.equal(resent.status, "sent", "reenvio pelo botão depois do check-out");
});
