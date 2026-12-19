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

test('extrato: situação do termo', async () => {
  const { termStatus } = await import('../src/components/extrato/extrato-data.ts');
  assert.deepEqual(termStatus(null, 0), { text: 'Sem consumo, sem termo', tone: 'muted' });
  assert.deepEqual(termStatus({ state: 'signed', signedAt: '2026-12-21T14:40:00.000Z' }, 12), { text: 'Termo assinado em 21/12, 11:40', tone: 'ok' });
  assert.deepEqual(termStatus({ state: 'none' }, 12), { text: 'Termo não assinado', tone: 'pending' });
  assert.deepEqual(termStatus({ state: 'stale' }, 12), { text: 'Consumo mudou: assinar de novo', tone: 'pending' });
  assert.equal(termStatus({ state: 'declined', reason: 'saiu cedo', declinedAt: 'x' }, 12).title, 'Motivo: saiu cedo');
  assert.equal(termStatus(null, 12), null);
});

test('extrato: aviso do envio pelo WhatsApp', async () => {
  const { deliveryMessage } = await import('../src/components/extrato/extrato-data.ts');
  assert.deepEqual(deliveryMessage({ status: 'sent' }, 'extrato'), { tone: 'success', text: 'Extrato enviado pelo WhatsApp.' });
  assert.deepEqual(
    deliveryMessage({ status: 'skipped', reason: 'O cliente não tem telefone no cadastro.' }, 'link'),
    { tone: 'warning', text: 'Link não enviado pelo WhatsApp: O cliente não tem telefone no cadastro.' }
  );
  assert.equal(deliveryMessage(undefined, 'extrato'), null);
  assert.deepEqual(deliveryMessage({ status: 'sent' }, 'ficha'), { tone: 'success', text: 'Ficha enviada pelo WhatsApp.' });
  assert.equal(deliveryMessage({ status: 'failed' }, 'ficha')?.text, 'Ficha não enviada pelo WhatsApp: tente de novo.');
});

test('extrato: check-out pede o termo', async () => {
  const { signatureRequiredTotal, termMissing, validWaiverReason } = await import('../src/components/extrato/extrato-data.ts');
  const error = { response: { status: 409, data: { details: { code: 'CONSUMPTIONS_SIGNATURE_REQUIRED', consumptionsTotal: 14 } } } };
  assert.equal(signatureRequiredTotal(error), 14);
  assert.equal(signatureRequiredTotal({ response: { status: 409, data: { details: { code: 'ROOM_OCCUPIED' } } } }), null);
  assert.equal(signatureRequiredTotal(new Error('x')), null);
  for (const state of ['none', 'pending', 'stale']) assert.equal(termMissing({ state }), true);
  for (const state of ['not_required', 'signed', 'declined']) assert.equal(termMissing({ state }), false);
  assert.equal(termMissing(null), false);
  assert.equal(validWaiverReason(' ok '), false);
  assert.equal(validWaiverReason('saiu cedo'), true);
});
