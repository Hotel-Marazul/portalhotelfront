import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("abrir a conversa do cliente pelo telefone do cadastro", async () => {
  await initializeDatabase();
  const previousWhatsappEnabled = env.WHATSAPP_ENABLED;
  env.WHATSAPP_ENABLED = true;
  const newClientId = randomUUID();
  const knownClientId = randomUUID();
  const noPhoneClientId = randomUUID();
  const knownContactId = randomUUID();
  const newPhone = "+5548999990001";
  // Cadastro com nono dígito; o contato chegou pela Evolution sem ele.
  const knownPhone = "+5548999990002";
  const knownPhoneOld = "+554899990002";
  const receptionist = await pool.query<{ id: string; email: string; role: "admin" | "receptionist" }>(
    "SELECT id, email, role FROM users WHERE role IN ('admin', 'receptionist') ORDER BY created_at ASC LIMIT 1"
  );
  assert.ok(receptionist.rows[0]);

  await pool.query(
    `INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164, automovel, placa)
     VALUES
       ($1, 'Cliente Novo no Whats', NULL, $4, $5, $5, '', ''),
       ($2, 'Cliente Conhecido', NULL, $6, $7, $7, '', ''),
       ($3, 'Cliente Sem Telefone', NULL, $8, '', NULL, '', '')`,
    [newClientId, knownClientId, noPhoneClientId,
      `conv-a-${newClientId}@example.com`, newPhone,
      `conv-b-${knownClientId}@example.com`, knownPhone,
      `conv-c-${noPhoneClientId}@example.com`]
  );
  await pool.query(
    `INSERT INTO whatsapp_contacts (id, remote_jid, phone_e164, push_name)
     VALUES ($1, $2, $3, 'Conhecido')`,
    [knownContactId, `${knownPhoneOld.slice(1)}@s.whatsapp.net`, knownPhoneOld]
  );
  const knownConversation = await pool.query<{ id: string }>(
    "INSERT INTO whatsapp_conversations (id, contact_id) VALUES ($1, $2) RETURNING id",
    [randomUUID(), knownContactId]
  );

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const authorization = `Bearer ${signAccessToken(receptionist.rows[0])}`;
  const open = (clientId: string) =>
    fetch(`http://127.0.0.1:${address.port}/api/whatsapp/clients/${clientId}/conversation`, {
      method: "POST",
      headers: { Authorization: authorization }
    });

  try {
    // Contato já existente (sem o nono dígito): reaproveita a conversa e vincula ao cliente.
    const known = await open(knownClientId);
    assert.equal(known.status, 200);
    assert.deepEqual(await known.json(), { conversationId: knownConversation.rows[0].id });
    const linked = await pool.query<{ client_id: string | null; linked_by_user_id: string | null }>(
      "SELECT client_id, linked_by_user_id FROM whatsapp_contacts WHERE id = $1",
      [knownContactId]
    );
    assert.equal(linked.rows[0]?.client_id, knownClientId);
    assert.equal(linked.rows[0]?.linked_by_user_id, receptionist.rows[0].id);

    // Cliente que nunca escreveu: cria contato e conversa vazia, sem mensagem.
    const created = await open(newClientId);
    assert.equal(created.status, 200);
    const { conversationId } = (await created.json()) as { conversationId: string };
    const again = await open(newClientId);
    assert.deepEqual(await again.json(), { conversationId });
    const contact = await pool.query<{ phone_e164: string; client_id: string; messages: number }>(
      `SELECT contact.phone_e164, contact.client_id,
              (SELECT COUNT(*)::int FROM whatsapp_messages WHERE conversation_id = conversation.id) AS messages
       FROM whatsapp_conversations conversation
       JOIN whatsapp_contacts contact ON contact.id = conversation.contact_id
       WHERE conversation.id = $1`,
      [conversationId]
    );
    assert.deepEqual(contact.rows[0], { phone_e164: newPhone, client_id: newClientId, messages: 0 });

    assert.equal((await open(noPhoneClientId)).status, 422);
    assert.equal((await open(randomUUID())).status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.query(
      "DELETE FROM whatsapp_contacts WHERE id = $1 OR client_id = ANY($2::uuid[])",
      [knownContactId, [newClientId, knownClientId]]
    );
    await pool.query("DELETE FROM clients WHERE id = ANY($1::uuid[])", [[newClientId, knownClientId, noPhoneClientId]]);
    env.WHATSAPP_ENABLED = previousWhatsappEnabled;
    await pool.end();
  }
});
