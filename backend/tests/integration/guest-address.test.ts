import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("endereço e profissão do hóspede: cadastro, leitura, edição sem os campos e histórico", async () => {
  assert.ok(process.env.DB_NAME?.endsWith("_test"), "Executar somente em banco descartável terminado em _test.");
  await initializeDatabase();
  const user = (await pool.query("SELECT id,email,role FROM users WHERE role='admin' LIMIT 1")).rows[0];
  assert.ok(user);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken(user)}` };
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api`;
  async function request(path: string, body?: unknown, method = "POST") {
    const response = await fetch(`${url}${path}`, { headers, method, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  }
  let clientId: string | undefined;
  try {
    const base = { fullName: "Hóspede Endereço", fone: "(41) 99999-0000" };
    const invalid = await request("/client/create", { ...base, state: "Paraná" });
    assert.equal(invalid.status, 400);
    assert.deepEqual(invalid.body.issues.fieldErrors.state, ["UF deve ter duas letras."]);

    const created = await request("/client/create", {
      ...base, address: "Rua das Flores, 10", city: "Curitiba", state: "pr", profession: "Professora",
      cep: "80010-000", neighborhood: "Centro"
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    clientId = created.body.id;
    assert.equal(created.body.state, "PR");

    const read = await request(`/client/${clientId}`, undefined, "GET");
    assert.equal(read.status, 200);
    assert.deepEqual(
      [read.body.address, read.body.city, read.body.state, read.body.profession],
      ["Rua das Flores, 10", "Curitiba", "PR", "Professora"]
    );

    assert.deepEqual([read.body.cep, read.body.neighborhood, read.body.livesAbroad, read.body.country], ["80010000", "Centro", false, ""]);

    // Cliente antigo que não envia os campos novos não apaga o que está salvo.
    const edited = await request(`/client/${clientId}`, { fullName: "Hóspede Endereço Silva", fone: base.fone }, "PUT");
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const kept = await request(`/client/${clientId}`, undefined, "GET");
    assert.deepEqual(
      [kept.body.fullName, kept.body.address, kept.body.city, kept.body.state, kept.body.profession],
      ["Hóspede Endereço Silva", "Rua das Flores, 10", "Curitiba", "PR", "Professora"]
    );
    assert.deepEqual([kept.body.cep, kept.body.neighborhood], ["80010000", "Centro"]);

    const changed = await request(`/client/${clientId}`, { fullName: "Hóspede Endereço Silva", fone: base.fone, city: "Londrina", profession: "" }, "PUT");
    assert.equal(changed.status, 200, JSON.stringify(changed.body));

    // Salvar de novo sem mudança não grava histórico.
    assert.equal((await request(`/client/${clientId}`, { fullName: "Hóspede Endereço Silva", fone: base.fone }, "PUT")).status, 200);

    const audit = (await pool.query<{ action: string; actor_user_id: string; target_type: string; details: { name: string; changes: Record<string, { before: unknown; after: unknown }> } }>(
      "SELECT action, actor_user_id, target_type, details FROM audit_events WHERE target_id = $1 ORDER BY occurred_at", [clientId]
    )).rows;
    assert.equal(audit.length, 2);
    assert.ok(audit.every((row) => row.action === "client_updated" && row.target_type === "client" && row.actor_user_id === user.id));
    assert.deepEqual(audit[0].details.changes, { fullName: { before: "Hóspede Endereço", after: "Hóspede Endereço Silva" } });
    assert.deepEqual(audit[1].details.changes, {
      city: { before: "Curitiba", after: "Londrina" },
      profession: { before: "Professora", after: null }
    });
    assert.equal(audit[1].details.name, "Hóspede Endereço Silva");
    assert.ok(!("cpf" in audit[1].details.changes));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (clientId) {
      await pool.query("DELETE FROM audit_events WHERE target_id = $1", [clientId]);
      await pool.query("DELETE FROM clients WHERE id = $1", [clientId]);
    }
    await pool.end();
  }
});
