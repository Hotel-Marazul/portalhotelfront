import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canManage, homePathFor, isUserRole, navItemsFor } from '../src/config/navigation.ts';

test('o Administrador vê tudo o que o Gerente vê e entra pela Gestão', () => {
  const keys = (role) => navItemsFor(role).map((item) => item.key);
  assert.deepEqual(keys('platform_admin').filter((key) => key !== 'usuarios' && key !== 'financeiro'), keys('admin'));
  assert.ok(keys('platform_admin').includes('usuarios'), 'Usuários só para o Administrador');
  assert.ok(!keys('admin').includes('usuarios'));
  assert.ok(!keys('receptionist').includes('usuarios'));
  assert.ok(keys('platform_admin').includes('financeiro'), 'Financeiro só para o Administrador');
  assert.ok(!keys('admin').includes('financeiro'));
  assert.ok(!keys('receptionist').includes('financeiro'));
  assert.ok(keys('platform_admin').includes('gestao'));
  assert.ok(!keys('receptionist').includes('gestao'));
  assert.equal(homePathFor('platform_admin'), '/gestao');
  assert.equal(homePathFor('receptionist'), '/dashboard');
});

test('canManage vale para Gerente e Administrador; manager não é papel', () => {
  assert.equal(canManage('platform_admin'), true);
  assert.equal(canManage('admin'), true);
  assert.equal(canManage('receptionist'), false);
  assert.equal(canManage(undefined), false);
  assert.equal(isUserRole('platform_admin'), true);
  assert.equal(isUserRole('manager'), false);
});
