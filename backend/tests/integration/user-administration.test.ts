import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";

test("a sessão é conferida no banco a cada requisição", async () => {
  await initializeDatabase();
  const id = randomUUID();
  const email = `sessao-${id}@example.test`;
  const password = `senha-${randomUUID()}`;
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Sessão', $2, $3, 'receptionist')",
    [id, email, await bcrypt.hash(password, 4)]
  );

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/api`;
  const login = (pass: string) => fetch(`${endpoint}/User/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: pass })
  });
  const me = (cookie: string) => fetch(`${endpoint}/User/me`, { headers: { Cookie: cookie } });
  const signIn = async () => {
    const response = await login(password);
    assert.equal(response.status, 200);
    return (response.headers.get("set-cookie") ?? "").split(";")[0];
  };

  try {
    const cookie = await signIn();
    const first = await me(cookie);
    assert.equal(first.status, 200);
    assert.equal((await first.json() as { role: string }).role, "receptionist");

    // Perfil trocado no banco vale já na próxima chamada, com o mesmo token.
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [id]);
    assert.equal((await (await me(cookie)).json() as { role: string }).role, "admin");
    assert.notEqual((await fetch(`${endpoint}/reservations/revenue-summary`, { headers: { Cookie: cookie } })).status, 403);

    // Versão da sessão aumentada (senha redefinida, desativação): o token antigo cai.
    await pool.query("UPDATE users SET session_version = session_version + 1 WHERE id = $1", [id]);
    const stale = await me(cookie);
    assert.equal(stale.status, 401);
    assert.match(stale.headers.get("set-cookie") ?? "", new RegExp(`^${env.AUTH_COOKIE_NAME}=;`));
    const renewed = await signIn();
    assert.equal((await me(renewed)).status, 200, "o login novo sai com a versão atual");

    // Token sem o claim ver, emitido antes desta mudança, é recusado.
    const legacy = jwt.sign({ sub: id, email, role: "admin" }, env.JWT_SECRET, { algorithm: "HS256" });
    assert.equal((await fetch(`${endpoint}/User/me`, { headers: { Authorization: `Bearer ${legacy}` } })).status, 401);

    // Desativado: a sessão aberta cai e o login responde igual a senha errada.
    await pool.query("UPDATE users SET active = false, deactivated_at = now() WHERE id = $1", [id]);
    assert.equal((await me(renewed)).status, 401);
    const blocked = await login(password);
    const wrong = await login("senha-errada");
    assert.equal(blocked.status, 401);
    assert.deepEqual(await blocked.json(), await wrong.json());

    // Usuário que não existe mais.
    await pool.query("UPDATE users SET active = true WHERE id = $1", [id]);
    const alive = await signIn();
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
    assert.equal((await me(alive)).status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
    await pool.end();
  }
});
