import assert from 'node:assert/strict';
import test from 'node:test';
import { slashToken, replaceSlashToken, fillQuickReply } from '../src/components/whatsapp/quick-replies.ts';

test('barra no cursor respeita URL, espaço e texto posterior', () => {
  assert.equal(slashToken('https://hotel.com', 9), null);
  assert.deepEqual(slashToken('Oi /pix amanhã', 7), { start: 3, end: 7, search: 'pix' });
  assert.equal(replaceSlashToken('Oi /pix amanhã', { start: 3, end: 7 }, 'Sinal'), 'Oi Sinal amanhã');
  assert.deepEqual(slashToken('/', 1), { start: 0, end: 1, search: '' });
});
test('campos pendentes são explícitos e não dependem de encontrar colchetes no rascunho', () => {
  const source = { text: 'Pix [completar chave_pix]', gaps: ['chave_pix'], parts: [{ text: 'Pix ', gap: false }, { text: '[completar chave_pix]', gap: true, key: 'chave_pix' }] };
  assert.deepEqual(fillQuickReply(source, {}), { text: 'Pix [completar chave_pix]', pending: ['chave_pix'] });
  assert.deepEqual(fillQuickReply(source, { chave_pix: 'abc' }), { text: 'Pix abc', pending: [] });
});
