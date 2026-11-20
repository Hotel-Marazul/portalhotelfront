import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/require-role.js';
import { errorHandler } from '../../middlewares/error-handler.js';
import { signAccessToken } from '../../utils/jwt.js';
import { quickRepliesRouter } from './quick-replies.routes.js';
import { pool } from '../../db/client.js';

test('rotas exigem login/admin e listagem da recepção filtra fatos e inativos no servidor', async () => {
  const app = express();
  app.use(express.json(), authMiddleware, requireRole('admin', 'receptionist'), quickRepliesRouter, errorHandler);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const adminId = randomUUID();
  const receptionId = randomUUID();
  const admin = signAccessToken({ id: adminId, email: 'admin@example.test', role: 'admin' });
  const reception = signAccessToken({ id: receptionId, email: 'desk@example.test', role: 'receptionist' });
  const original = pool.query;
  let sql = '';
  let values: unknown[] = [];
  const roles = new Map<string, string>();
  // O authMiddleware confere a sessão no banco; o mock responde por ele com o papel do token.
  pool.query = (async (query: string, args: unknown[]) => {
    if (query.includes('session_version')) {
      const role = roles.get(String(args[0]));
      return { rows: role ? [{ email: 'x@example.test', role, name: 'Teste', active: true, must_change_password: false, session_version: 0 }] : [] };
    }
    sql = query; values = args; return { rows: [] };
  }) as typeof pool.query;
  const request = (path: string, token?: string, method = 'GET', body?: unknown) => fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  roles.set(adminId, 'admin');
  roles.set(receptionId, 'receptionist');
  try {
    assert.equal((await request('/quick-replies')).status, 401);
    assert.equal((await request('/quick-replies', reception, 'POST', { shortcut: 'oi', title: 'Oi', body: 'Oi' })).status, 403);
    assert.equal((await request('/hotel-knowledge', reception, 'POST', { key: 'cafe', title: 'Café', value: '7h' })).status, 403);
    assert.equal((await request('/quick-replies', admin, 'POST', { shortcut: 'oi', title: 'Oi', body: '{inventado}' })).status, 400);
    assert.equal((await request('/hotel-knowledge?includeInactive=1', reception)).status, 200);
    assert.match(sql, /visibility = 'public'/);
    assert.equal(values[0], false);
    assert.equal((await request('/quick-replies?includeInactive=1', admin)).status, 200);
    assert.equal(values[0], true);
    assert.equal((await request('/quick-replies?search=' + 'a'.repeat(101), reception)).status, 400);
    assert.equal((await request('/hotel-knowledge/' + randomUUID(), reception)).status, 404);
  } finally {
    pool.query = original;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
