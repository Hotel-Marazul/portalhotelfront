import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canUseStatement, fileNameFromDisposition } from '../src/components/extrato/extrato-data.ts';

test('extrato: só com hóspede em casa ou depois do check-out', () => {
  assert.equal(canUseStatement('EmAndamento'), true);
  assert.equal(canUseStatement('Concluída'), true);
  for (const status of ['Pendente', 'Confirmada', 'Cancelada']) assert.equal(canUseStatement(status), false);
});

test('extrato: nome do arquivo pelo cabeçalho', () => {
  assert.equal(fileNameFromDisposition('attachment; filename="extrato-quarto-103-2026-12-16.pdf"'), 'extrato-quarto-103-2026-12-16.pdf');
  assert.equal(fileNameFromDisposition(null), 'extrato.pdf');
  assert.equal(fileNameFromDisposition('inline', 'x.pdf'), 'x.pdf');
});

test('extrato: rótulo do termo', async () => {
  const { signatureLabel } = await import('../src/components/extrato/extrato-data.ts');
  assert.equal(signatureLabel({ state: 'signed', signedAt: '' }), 'Termo assinado');
  assert.equal(signatureLabel({ state: 'stale' }), 'Consumo mudou: assinar de novo');
  assert.equal(signatureLabel({ state: 'none' }), null);
  assert.equal(signatureLabel(null), null);
});
