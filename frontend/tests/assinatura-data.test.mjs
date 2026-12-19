import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayAndTime, firstName, fitInto, fullDate, isInvalidLinkStatus } from '../src/components/assinatura/assinatura-data.ts';

test('assinatura: datas no fuso do hotel e primeiro nome', () => {
  assert.equal(fullDate('2026-12-21T02:30:00.000Z'), '20/12/2026');
  assert.equal(dayAndTime('2026-12-21T14:42:00.000Z'), '21/12 às 11:42');
  assert.equal(firstName('  Mariana Exemplo Souza '), 'Mariana');
});

test('assinatura: link inválido para 400, 404 e 410', () => {
  for (const status of [400, 404, 410]) assert.equal(isInvalidLinkStatus(status), true);
  for (const status of [200, 429, 500]) assert.equal(isInvalidLinkStatus(status), false);
});

test('assinatura: o desenho cabe em 600×200 sem distorcer', () => {
  assert.deepEqual(fitInto(300, 150), { scale: 4 / 3, dx: 100, dy: 0 });
  assert.deepEqual(fitInto(600, 100), { scale: 1, dx: 0, dy: 50 });
});
