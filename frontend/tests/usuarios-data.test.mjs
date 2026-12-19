import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeAuditEvent, lastAccessLabel, sortUsers, validatePasswordChange, validateUserForm } from '../src/components/usuarios/usuarios-data.ts';

test('troca de senha: atual, 12 caracteres, diferente e confirmada', () => {
  assert.equal(validatePasswordChange('', 'nova-senha-123', 'nova-senha-123'), 'Digite a senha atual.');
  assert.match(validatePasswordChange('atual', 'curta', 'curta'), /12 caracteres/);
  assert.match(validatePasswordChange('mesma-senha-123', 'mesma-senha-123', 'mesma-senha-123'), /diferente/);
  assert.match(validatePasswordChange('atual', 'nova-senha-123', 'outra-senha-123'), /confirmação/);
  assert.equal(validatePasswordChange('atual', 'nova-senha-123', 'nova-senha-123'), null);
});

test('cadastro exige nome, e-mail e senha provisória; edição só o nome', () => {
  const empty = { name: '', email: 'x', role: 'receptionist', password: '' };
  assert.deepEqual(Object.keys(validateUserForm(empty, false)).sort(), ['email', 'name', 'password']);
  assert.deepEqual(Object.keys(validateUserForm(empty, true)), ['name']);
  assert.deepEqual(validateUserForm({ name: 'Ana', email: 'ana@hotel.com', role: 'admin', password: 'provisoria-123' }, false), {});
});

test('último acesso e ordem da lista', () => {
  const now = new Date(2026, 10, 19, 15, 0);
  assert.equal(lastAccessLabel(null, now), 'Nunca entrou');
  assert.match(lastAccessLabel(new Date(2026, 10, 19, 9, 5).toISOString(), now), /^Hoje, 09:05$/);
  assert.match(lastAccessLabel(new Date(2026, 10, 18, 22, 0).toISOString(), now), /^Ontem/);
  assert.equal(lastAccessLabel(new Date(2026, 10, 1, 10, 0).toISOString(), now), '01/11/2026');
  const user = (name, role, active = true) => ({ id: name, name, email: `${name}@x`, role, active, mustChangePassword: false, deactivatedAt: null, lastLoginAt: null, createdAt: '' });
  assert.deepEqual(
    sortUsers([user('Zé', 'receptionist'), user('Bia', 'admin', false), user('Ana', 'receptionist'), user('Dono', 'platform_admin')]).map((u) => u.name),
    ['Dono', 'Ana', 'Zé', 'Bia']
  );
});

test('histórico em português, com antes e depois', async () => {
  const { describeAuditEvent, summarizeUserAgent, periodRange } = await import('../src/components/usuarios/usuarios-data.ts');
  const base = { id: '1', occurredAt: '', actor: { id: 'a', email: 'x@y', name: 'Dono' }, target: { type: 'user', id: 'u', name: 'Ana' }, ip: null, userAgent: null };
  assert.equal(describeAuditEvent({ ...base, action: 'login_failed', details: { reason: 'wrong_password' } }), 'Senha errada');
  assert.equal(describeAuditEvent({ ...base, action: 'user_updated', details: { role: { before: 'receptionist', after: 'admin' } } }), 'Ana · Perfil: Recepção → Gerente');
  assert.equal(describeAuditEvent({ ...base, action: 'client_updated', details: { name: 'Maria', changes: { city: { before: null, after: 'Curitiba' }, state: { before: null, after: 'PR' }, profession: { before: 'Professora', after: null } } } }), 'Maria · Cidade: — → Curitiba · UF: — → PR · Profissão: Professora → —');
  assert.match(describeAuditEvent({ ...base, target: { type: 'category', id: 'c', name: null }, action: 'category_price_changed', details: { name: 'Standard', changes: { couplePrice: { before: 300, after: 320 } } } }), /^Standard · Casal: R\$\s?300,00 → R\$\s?320,00$/);
  assert.match(describeAuditEvent({ ...base, action: 'payment_reversed', details: { paymentId: 'p', amount: 120, method: 'Pix', reason: 'duplicado' } }), /120,00 · Pix · “duplicado”/);
  assert.equal(describeAuditEvent({ ...base, action: 'whatsapp_automatic_reply_added', details: { preview: 'Olá! Você está falando com o Hotel Marazul!' } }), '“Olá! Você está falando com o Hotel Marazul!”');
  assert.match(describeAuditEvent({ ...base, action: 'rate_plan_changed', details: { name: 'Réveillon', changes: { 'amount:Luxo · café · casal': { before: 4000, after: 4200 }, minimumNights: { before: 3, after: 4 } } } }), /^Réveillon · Luxo · café · casal: R\$\s?4\.000,00 → R\$\s?4\.200,00 · Mínimo de noites: 3 → 4$/);
  assert.equal(summarizeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), 'Chrome · Windows');
  assert.equal(summarizeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'), 'Safari · iPhone');
  assert.deepEqual(periodRange(7, new Date(2026, 10, 19)), { from: '2026-11-13', to: '2026-11-19' });
});

test('hotel rules change lists added and removed rules', () => {
  const event = { id: 'e', occurredAt: '', action: 'hotel_rules_changed', actor: null, target: null, ip: null, userAgent: null,
    details: { before: ['Sem animais.', 'Check-out até 12h.'], after: ['Check-out até 12h.', 'Silêncio depois das 22h.'] } };
  assert.equal(describeAuditEvent(event), '+ Silêncio depois das 22h. · − Sem animais.');
  assert.equal(describeAuditEvent({ ...event, details: { before: ['A b c', 'D e f'], after: ['D e f', 'A b c'] } }), 'Ordem das regras alterada');
});
