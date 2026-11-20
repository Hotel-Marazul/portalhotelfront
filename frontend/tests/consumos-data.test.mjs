import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrice, validateItemForm } from '../src/components/consumos/consumos-data.ts';

test('item de consumo: preço em reais e validação', () => {
  assert.equal(parsePrice('7'), 7);
  assert.equal(parsePrice('7,5'), 7.5);
  assert.equal(parsePrice('R$ 1.250,00'), 1250);
  assert.equal(parsePrice('0'), null);
  assert.equal(parsePrice('abc'), null);
  assert.deepEqual(validateItemForm(' Água 500 ml ', '5,00'), { ok: true, body: { name: 'Água 500 ml', unitPrice: 5 } });
  const bad = validateItemForm('', '');
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['name', 'price']);
});

test('histórico: mudança de preço de item', async () => {
  const { describeAuditEvent } = await import('../src/components/usuarios/usuarios-data.ts');
  const event = { id: '1', occurredAt: '', actor: null, target: { type: 'consumption_item', id: 'i', name: null }, ip: null, userAgent: null,
    action: 'consumption_item_changed', details: { name: 'Coca-Cola lata 350 ml', changes: { unitPrice: { before: 7, after: 8 } } } };
  assert.match(describeAuditEvent(event), /^Coca-Cola lata 350 ml · Preço: R\$\s?7,00 → R\$\s?8,00$/);
});

test('lançamento: andamento, quantidade e valor em centavos', async () => {
  const { canLaunchConsumption, clampQuantity, launchAmount } = await import('../src/components/consumos/consumos-data.ts');
  assert.equal(canLaunchConsumption('EmAndamento'), true);
  assert.equal(canLaunchConsumption('Concluída'), true);
  assert.equal(canLaunchConsumption('Confirmada'), false);
  assert.equal(canLaunchConsumption('Cancelada'), false);
  assert.equal(clampQuantity(0), 1);
  assert.equal(clampQuantity(150), 99);
  assert.equal(launchAmount(7, 2), 14);
  assert.equal(launchAmount(0.1, 3), 0.3);
});
