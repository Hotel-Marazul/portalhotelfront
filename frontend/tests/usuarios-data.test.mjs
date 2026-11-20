import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastAccessLabel, sortUsers, validatePasswordChange, validateUserForm } from '../src/components/usuarios/usuarios-data.ts';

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
