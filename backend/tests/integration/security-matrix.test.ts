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
import { signAccessToken } from "../../src/utils/jwt.js";

type Route = { method: string; path: string };

// Toda rota atrás do authMiddleware. Sem token, nenhuma pode responder outra coisa que 401.
function protectedRoutes(id: string): Route[] {
  return [
    { method: "GET", path: "/User/me" },
    { method: "GET", path: "/Categories" },
    { method: "GET", path: "/categories" },
    { method: "POST", path: "/Categories/create" },
    { method: "PUT", path: `/Categories/update/${id}` },
    { method: "DELETE", path: `/Categories/delete/${id}` },
    { method: "GET", path: "/client" },
    { method: "GET", path: `/client/${id}` },
    { method: "POST", path: "/client/create" },
    { method: "PUT", path: `/client/${id}` },
    { method: "DELETE", path: `/client/${id}` },
    { method: "GET", path: "/GuestPricingRule" },
    { method: "GET", path: "/pricing-rules" },
    { method: "POST", path: "/pricing-rules" },
    { method: "PUT", path: `/pricing-rules/${id}` },
    { method: "GET", path: "/rooms" },
    { method: "GET", path: "/Rooms" },
    { method: "GET", path: "/rooms/availability" },
    { method: "GET", path: "/rooms/summary" },
    { method: "PATCH", path: `/rooms/${id}/housekeeping` },
    { method: "POST", path: "/Rooms" },
    { method: "PUT", path: `/Rooms/update/${id}` },
    { method: "DELETE", path: `/Rooms/delete/${id}` },
    { method: "GET", path: "/reservations" },
    { method: "POST", path: "/reservations" },
    { method: "POST", path: "/reservations/group" },
    { method: "POST", path: "/reservations/quote" },
    { method: "GET", path: `/reservations/${id}` },
    { method: "PUT", path: `/reservations/${id}` },
    { method: "PATCH", path: `/reservations/${id}/notes` },
    { method: "POST", path: `/reservations/${id}/cancel` },
    { method: "DELETE", path: `/Reservations/${id}` },
    { method: "POST", path: `/reservations/${id}/transitions` },
    { method: "GET", path: `/reservations/${id}/payments` },
    { method: "POST", path: `/reservations/${id}/payments` },
    { method: "POST", path: `/reservations/${id}/payments/${id}/reverse` },
    { method: "GET", path: "/reservations/counter-summary" },
    { method: "GET", path: "/reservations/revenue-summary" },
    { method: "GET", path: "/whatsapp/status" },
    { method: "GET", path: "/whatsapp/queue" },
    { method: "POST", path: `/clients/${id}/deactivate` },
    { method: "POST", path: `/clients/${id}/reactivate` },
    { method: "POST", path: `/rooms/${id}/deactivate` },
    { method: "POST", path: `/rooms/${id}/reactivate` },
    { method: "POST", path: `/categories/${id}/deactivate` },
    { method: "POST", path: `/categories/${id}/reactivate` },
    { method: "GET", path: "/whatsapp/configuration" },
    { method: "POST", path: "/account/password" },
    { method: "GET", path: "/consumption-items" },
    { method: "GET", path: "/cep/88010001" },
    { method: "GET", path: `/reservations/${id}/statement.pdf` },
    { method: "POST", path: `/reservations/${id}/statement/signature-requests` },
    { method: "GET", path: `/reservations/${id}/statement/signature` },
    { method: "GET", path: "/hotel-rules" },
    { method: "PUT", path: "/hotel-rules" },
    { method: "POST", path: `/reservations/${id}/statement/whatsapp` },
    { method: "GET", path: `/reservations/${id}/check-in-form.pdf` },
    { method: "POST", path: `/reservations/${id}/check-in-form/signature-requests` },
    { method: "GET", path: `/reservations/${id}/check-in-form/signature` },
    { method: "POST", path: `/reservations/${id}/check-in-form/whatsapp` },
    { method: "POST", path: `/reservations/${id}/check-in-form/signature-link/whatsapp` },
    { method: "POST", path: `/reservations/${id}/statement/signature-link/whatsapp` },
    ...platformAdminOnlyRoutes(id)
  ];
}

// Só o Administrador. Gerente e recepção recebem 403 antes de qualquer validação ou escrita.
function platformAdminOnlyRoutes(id: string): Route[] {
  return [
    { method: "GET", path: "/users" },
    { method: "POST", path: "/users" },
    { method: "PATCH", path: `/users/${id}` },
    { method: "POST", path: `/users/${id}/deactivate` },
    { method: "POST", path: `/users/${id}/reactivate` },
    { method: "POST", path: `/users/${id}/reset-password` },
    { method: "GET", path: "/audit-events" },
    { method: "GET", path: "/seasons" },
    { method: "POST", path: "/seasons" },
    { method: "PATCH", path: `/seasons/${id}` },
    { method: "GET", path: "/finance/summary" },
    { method: "GET", path: `/expenses?seasonId=${id}` },
    { method: "POST", path: "/expenses" },
    { method: "PATCH", path: `/expenses/${id}` },
    { method: "POST", path: `/expenses/${id}/void` }
  ];
}

// Só o gerente. A recepção recebe 403 antes de qualquer validação ou escrita.
function adminOnlyRoutes(id: string): Route[] {
  return [
    { method: "POST", path: "/Categories/create" },
    { method: "PUT", path: `/Categories/update/${id}` },
    { method: "DELETE", path: `/Categories/delete/${id}` },
    { method: "POST", path: "/pricing-rules" },
    { method: "PUT", path: `/pricing-rules/${id}` },
    { method: "POST", path: "/Rooms" },
    { method: "PUT", path: `/Rooms/update/${id}` },
    { method: "DELETE", path: `/Rooms/delete/${id}` },
    { method: "DELETE", path: `/client/${id}` },
    { method: "POST", path: `/clients/${id}/deactivate` },
    { method: "POST", path: `/clients/${id}/reactivate` },
    { method: "POST", path: `/rooms/${id}/deactivate` },
    { method: "POST", path: `/rooms/${id}/reactivate` },
    { method: "POST", path: `/categories/${id}/deactivate` },
    { method: "POST", path: `/categories/${id}/reactivate` },
    { method: "POST", path: `/reservations/${id}/payments/${id}/reverse` },
    { method: "GET", path: "/reservations/revenue-summary" },
    { method: "POST", path: "/consumption-items" },
    { method: "PUT", path: `/consumption-items/${id}` },
    { method: "PUT", path: "/hotel-rules" },
    { method: "POST", path: `/consumption-items/${id}/deactivate` },
    { method: "POST", path: `/consumption-items/${id}/reactivate` },
    { method: "GET", path: "/whatsapp/configuration" },
    { method: "POST", path: "/whatsapp/connection/qr" },
    { method: "DELETE", path: "/whatsapp/connection" },
    { method: "POST", path: "/whatsapp/history-sync" },
    { method: "POST", path: "/whatsapp/learning/recompute" },
    { method: "POST", path: `/whatsapp/learning/rules/${id}/accept` }
  ];
}

test("autenticação, papéis e origem barram cada rota protegida", async () => {
  await initializeDatabase();
  const previousEnabled = env.WHATSAPP_ENABLED;
  env.WHATSAPP_ENABLED = true;

  const id = randomUUID();
  const password = `senha-${randomUUID()}`;
  const loginUser = { id: randomUUID(), email: `security-${id}@example.test`, role: "receptionist" as const };
  await pool.query(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Security Fixture', $2, $3, 'receptionist')",
    [loginUser.id, loginUser.email, await bcrypt.hash(password, 4)]
  );

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/api`;
  const call = (route: Route, headers: Record<string, string> = {}) =>
    fetch(`${endpoint}${route.path}`, { method: route.method, headers });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const claims = { sub: loginUser.id, email: loginUser.email, role: "admin" };

  try {
    for (const route of protectedRoutes(id)) {
      assert.equal((await call(route)).status, 401, `sem token ${route.method} ${route.path}`);
    }

    const forged = [
      ["segredo errado", jwt.sign(claims, "outro-segredo-0123456789abcdef0123")],
      ["alg none", jwt.sign(claims, "", { algorithm: "none" })],
      ["expirado", jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 60 }, env.JWT_SECRET)],
      ["token de serviço antigo", "x".repeat(64)],
      // Token das ferramentas do assistente: mesmo segredo, outra audiência, nunca é sessão.
      ["token das ferramentas", jwt.sign({ ...claims, scope: "assistant:read" }, env.JWT_SECRET, { audience: "assistant-tools", jwtid: id, expiresIn: 60 })]
    ] as const;
    for (const [label, token] of forged) {
      const response = await call({ method: "GET", path: "/reservations" }, {
        ...bearer(token),
        "x-agent-initiator": loginUser.id,
        "x-agent-context-signature": "00".repeat(32)
      });
      assert.equal(response.status, 401, label);
    }

    // Consultas internas do agente: nem sem credencial, nem com a sessão de alguém.
    for (const path of ["/availability", "/day", "/reservations/search", "/reservations/open"]) {
      const internal = `http://127.0.0.1:${address.port}/internal/assistant-tools${path}`;
      assert.equal((await fetch(internal, { method: "POST" })).status, 401, `interna sem credencial ${path}`);
      assert.equal((await fetch(internal, { method: "POST", headers: bearer(signAccessToken(loginUser)) })).status, 401, `interna com sessão ${path}`);
    }

    const receptionist = bearer(signAccessToken(loginUser));
    for (const route of [...adminOnlyRoutes(id), ...platformAdminOnlyRoutes(id)]) {
      assert.equal((await call(route, receptionist)).status, 403, `recepção ${route.method} ${route.path}`);
    }

    // O papel vale do banco: um token que diz admin não promove a recepção.
    const claimsAdmin = bearer(signAccessToken({ ...loginUser, role: "admin" }));
    assert.equal((await call({ method: "GET", path: "/reservations/revenue-summary" }, claimsAdmin)).status, 403, "papel do token não vale");

    // O Administrador herda tudo do Gerente: nenhuma rota de admin pode responder 403 a ele.
    await pool.query("UPDATE users SET role = 'platform_admin' WHERE id = $1", [loginUser.id]);
    const platformAdmin = bearer(signAccessToken({ ...loginUser, role: "platform_admin" }));
    for (const route of adminOnlyRoutes(id)) {
      assert.notEqual((await call(route, platformAdmin)).status, 403, `administrador ${route.method} ${route.path}`);
    }

    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [loginUser.id]);
    const admin = bearer(signAccessToken({ ...loginUser, role: "admin" }));
    for (const route of platformAdminOnlyRoutes(id)) {
      assert.equal((await call(route, admin)).status, 403, `gerente ${route.method} ${route.path}`);
    }
    assert.equal((await call({ method: "POST", path: "/agent/chat" }, admin)).status, 404, "chat do agente removido");
    assert.equal((await call({ method: "GET", path: "/agent/health" }, admin)).status, 404, "health do agente removido");

    const foreign = await call({ method: "POST", path: `/reservations/${id}/cancel` }, {
      ...admin,
      Origin: "https://evil.example"
    });
    assert.equal(foreign.status, 403, "mutação de outra origem");

    const webhook = await fetch(`${endpoint}/whatsapp/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": "errado" },
      body: "{}"
    });
    assert.equal(webhook.status, 401, "webhook sem o segredo");

    const login = (email: string, pass: string) => fetch(`${endpoint}/User/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: pass })
    });
    const unknown = await login(`ninguem-${id}@example.test`, password);
    const wrong = await login(loginUser.email, "senha-errada");
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(await unknown.json(), await wrong.json(), "e-mail inexistente e senha errada respondem igual");

    const ok = await login(loginUser.email, password);
    assert.equal(ok.status, 200);
    const body = await ok.json() as Record<string, unknown>;
    assert.equal(body.token, undefined, "o token não vai no corpo");
    const cookie = ok.headers.get("set-cookie") ?? "";
    assert.match(cookie, new RegExp(`^${env.AUTH_COOKIE_NAME}=`));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.query("DELETE FROM users WHERE id = $1", [loginUser.id]);
    env.WHATSAPP_ENABLED = previousEnabled;
    await pool.end();
  }
});
