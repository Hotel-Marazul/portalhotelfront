import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { ingestWebhookPayload } from "../../src/modules/whatsapp/ingestion.service.js";
import { sendMessage, OutboundError } from "../../src/modules/whatsapp/outbound.service.js";
import { loadAiConversationMessages } from "../../src/modules/whatsapp/message-context.js";
import { signAccessToken } from "../../src/utils/jwt.js";

const inbound = JSON.parse(readFileSync("tests/fixtures/whatsapp/messages-upsert-inbound-text.json", "utf8"));
const outbound = JSON.parse(readFileSync("tests/fixtures/whatsapp/messages-upsert-outbound-text.json", "utf8"));
const GREETING = "🌊 Olá! Você está falando com o Hotel Marazul!\n\nEm instantes a recepção responde.";

test("mensagem automática do WhatsApp Business não conta como resposta da recepção", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const previousEnabled = env.WHATSAPP_ENABLED;
  env.WHATSAPP_ENABLED = true;
  const adminId = randomUUID();
  const receptionId = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Gerente', $2, 'x', 'admin'), ($3, 'Recepção', $4, 'x', 'receptionist')`,
    [adminId, `${adminId}@example.test`, receptionId, `${receptionId}@example.test`]);
  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const call = async (path: string, method = "GET", body?: unknown, userId = adminId, role = "admin") => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: role as "admin" })}` },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };

  const phone = `55119998${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`;
  const remoteJid = `${phone}@s.whatsapp.net`;
  const base = Number(inbound.data.messageTimestamp) + 1_000;
  const message = (fromMe: boolean, text: string, offset: number) => {
    const fixture = fromMe ? outbound : inbound;
    return {
      ...fixture, instance: "Marazul",
      data: { ...fixture.data, key: { ...fixture.data.key, remoteJid, id: `fixture-auto-${randomUUID()}` }, messageTimestamp: base + offset,
        pushName: "Pessoa Fixture", message: { conversation: text } }
    };
  };
  const state = async () => (await pool.query<{ id: string; awaiting: boolean; unread: number; first_response: boolean }>(
    `SELECT c.id, c.awaiting_since IS NOT NULL AS awaiting, c.unread_count AS unread, e.first_response_at IS NOT NULL AS first_response
     FROM whatsapp_conversations c JOIN whatsapp_contacts contact ON contact.id = c.contact_id
     LEFT JOIN whatsapp_episodes e ON e.id = c.current_episode_id WHERE contact.remote_jid = $1`, [remoteJid])).rows[0];

  let replyId: string | undefined;
  try {
    // Mensagem antiga igual à saudação, de antes do cadastro.
    await ingestWebhookPayload(message(true, `  ${GREETING.replace("\n\n", "\n\n\n")}  `, 0), "Marazul");

    // Só a gerência vê e altera a lista.
    assert.equal((await call("/whatsapp/automatic-replies", "GET", undefined, receptionId, "receptionist")).status, 403);
    assert.equal((await call("/whatsapp/automatic-replies", "POST", { text: GREETING }, receptionId, "receptionist")).status, 403);
    const before = await state();
    const created = await call("/whatsapp/automatic-replies", "POST", { text: GREETING });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    replyId = created.body.reply.id;
    assert.equal(created.body.tagged, 1);
    assert.deepEqual(await state(), before, "cadastrar não muda o estado da conversa");
    assert.equal((await call("/whatsapp/automatic-replies", "POST", { text: `${GREETING} ` })).status, 409);
    const list = await call("/whatsapp/automatic-replies");
    assert.ok(list.body.items.some((item: { id: string }) => item.id === replyId));
    const audit = await pool.query("SELECT 1 FROM audit_events WHERE action = 'whatsapp_automatic_reply_added' AND target_id = $1", [replyId]);
    assert.equal(audit.rowCount, 1);

    // Atendimento novo: a mensagem antiga (de antes do cadastro) não vale como primeira resposta.
    await pool.query("UPDATE whatsapp_episodes SET first_response_at = NULL WHERE conversation_id = (SELECT id FROM whatsapp_conversations WHERE contact_id = (SELECT id FROM whatsapp_contacts WHERE remote_jid = $1))", [remoteJid]);
    // Hóspede escreve; a saudação sai sozinha (com uma quebra de linha a mais) e a conversa continua aguardando.
    await ingestWebhookPayload(message(false, "Oi, tem quarto?", 10), "Marazul");
    // Quebra de linha a mais no meio e nas pontas; a Evolution entrega a mesma mensagem duas vezes.
    const greeting = message(true, `\n${GREETING.replace("\n\n", "\n \n\n")}\n`, 12);
    await ingestWebhookPayload(greeting, "Marazul");
    await ingestWebhookPayload(greeting, "Marazul");
    const afterGreeting = await state();
    assert.ok(afterGreeting);
    assert.deepEqual([afterGreeting.awaiting, afterGreeting.unread, afterGreeting.first_response], [true, 1, false]);
    const detail = await call(`/whatsapp/conversations/${afterGreeting.id}`);
    assert.equal(detail.body.isFirstOutbound, true, "a saudação não conta como primeiro contato");
    const timeline = await call(`/whatsapp/conversations/${afterGreeting.id}/messages`);
    const items = timeline.body.items.filter((item: { kind: string }) => item.kind === "message");
    assert.deepEqual(items.map((item: { automatic: boolean }) => item.automatic), [true, false, true]);
    const context = await loadAiConversationMessages(afterGreeting.id);
    assert.ok(context.some((item) => item.text?.startsWith("[Mensagem automática do WhatsApp] ")));

    // A saudação não conta como "alguém respondeu enquanto você escrevia".
    // Sem Evolution no teste, o envio passa da checagem e falha só na entrega.
    const guestMessage = items[1] as { id: string };
    await pool.query(
      `INSERT INTO whatsapp_instances (id, name, connection_state, state_changed_at) VALUES ($1, $2, 'open', NOW())
       ON CONFLICT (name) DO UPDATE SET connection_state = 'open'`, [randomUUID(), env.EVOLUTION_INSTANCE]);
    await assert.rejects(
      sendMessage({ conversationId: afterGreeting.id, userId: receptionId, text: "Temos sim!", clientRequestId: randomUUID(), lastSeenMessageId: guestMessage.id }),
      (error: unknown) => error instanceof OutboundError && error.code === "whatsapp_send_failed"
    );

    // Resposta humana pelo celular continua tirando de "aguardando".
    await ingestWebhookPayload(message(true, "Certo", 30), "Marazul");
    const afterHuman = await state();
    assert.deepEqual([afterHuman?.awaiting, afterHuman?.unread, afterHuman?.first_response], [false, 0, true]);

    // Remover não desmarca o passado.
    assert.equal((await call(`/whatsapp/automatic-replies/${replyId}`, "DELETE")).status, 204);
    const stillTagged = await pool.query("SELECT COUNT(*)::int AS total FROM whatsapp_messages WHERE conversation_id = $1 AND automatic", [afterGreeting.id]);
    assert.equal(stillTagged.rows[0].total, 2);
    replyId = undefined;
  } finally {
    env.WHATSAPP_ENABLED = previousEnabled;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (replyId) await pool.query("DELETE FROM whatsapp_automatic_replies WHERE id = $1", [replyId]);
    await pool.query("DELETE FROM whatsapp_contacts WHERE remote_jid = $1", [remoteJid]);
  }
});
