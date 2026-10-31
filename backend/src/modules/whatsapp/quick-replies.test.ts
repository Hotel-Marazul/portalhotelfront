import assert from 'node:assert/strict';
import test from 'node:test';
import { quickReplyBodySchema, expandTemplate, knowledgeBodySchema, publicKnowledgeContext } from './quick-replies.contract.js';

test('normaliza atalhos e rejeita variáveis desconhecidas e campos extras', () => {
  assert.equal(quickReplyBodySchema.parse({ shortcut: '/OLA', title: 'Oi', body: 'Oi {nome}' }).shortcut, 'ola');
  for (const body of ['{valor_sinal}', '{nome.__proto__}', '{foo}', '{nome']) {
    assert.equal(quickReplyBodySchema.safeParse({ shortcut: 'oi', title: 'Oi', body }).success, false);
  }
  assert.equal(quickReplyBodySchema.safeParse({ shortcut: 'oi', title: 'Oi', body: 'Oi', tenantId: 'outro' }).success, false);
  assert.equal(knowledgeBodySchema.safeParse({ key: 'wifi', title: 'Senha', value: 'senha=abc', visibility: 'public' }).success, false);
});

test('expande só fontes explícitas e mantém lacunas estruturadas únicas', () => {
  const result = expandTemplate('Oi {nome}! {quarto} / {quarto} / {chave_pix}', { nome: 'Ana' });
  assert.equal(result.text, 'Oi Ana! [completar quarto] / [completar quarto] / [completar chave_pix]');
  assert.deepEqual(result.gaps, ['quarto', 'chave_pix']);
  assert.equal(result.parts.filter(p => p.gap).length, 3);
  assert.equal(expandTemplate('{nome}', {}).gaps[0], 'nome');
});

test('contexto público filtra internos/inativos, ordena e limita sem cortar valores', () => {
  const fact = (key: string, value: string, visibility = 'public', active = true) => ({ key, value, visibility, active });
  const result = publicKnowledgeContext([fact('z', 'ok'), fact('a', 'primeiro'), fact('senha', 'segredo', 'internal'), fact('old', 'antigo', 'public', false)]);
  assert.deepEqual(result.facts, [{ key: 'a', value: 'primeiro' }, { key: 'z', value: 'ok' }]);
  const limited = publicKnowledgeContext(Array.from({ length: 40 }, (_, i) => fact(`key${i}`, 'x'.repeat(2000))));
  assert.equal(limited.truncated, true);
  assert.ok(JSON.stringify(limited.facts).length <= 12000);
  assert.ok(limited.facts.every(f => f.value.length === 2000));
});

test('validação de envio exige preenchimento explícito e detecta prévia vencida/alheia', async () => {
  const { validateQuickReplyUses } = await import('./quick-replies.service.js');
  const { createHash } = await import('node:crypto');
  const snapshot = createHash('sha256').update(JSON.stringify({ version: 1, values: { nome: 'Ana' }, relevant: [] })).digest('hex');
  let present = true;
  let changed = false;
  const db = { query: async (sql: string) => {
    if (sql.includes('FROM whatsapp_quick_reply_expansions')) return { rows: present ? [{ reply_id: 'reply', reservation_id: null, snapshot, gaps: ['chave_pix'] }] : [] };
    if (sql.includes('FROM whatsapp_quick_replies')) return { rows: [{ version: changed ? 2 : 1, body: 'Oi {nome} {chave_pix}' }] };
    if (sql.includes('FROM whatsapp_conversations')) return { rows: [{ client_id: 'client', name: 'Ana Silva' }] };
    if (sql.includes('FROM whatsapp_hotel_facts')) return { rows: [] };
    throw new Error('Consulta inesperada');
  } };
  const use = { expansionId: 'id', fillings: {} };
  await assert.rejects(() => validateQuickReplyUses(db as never, 'conversation', 'user', 'sem colchetes', [use]), /Complete os campos/);
  use.fillings = { chave_pix: 'chave comercial' };
  await validateQuickReplyUses(db as never, 'conversation', 'user', 'Pix chave comercial', [use]);
  await assert.rejects(() => validateQuickReplyUses(db as never, 'conversation', 'user', '[completar chave_pix]', [use]), /Complete os campos/);
  changed = true;
  await assert.rejects(() => validateQuickReplyUses(db as never, 'conversation', 'user', 'Oi', [use]), /dados do modelo mudaram/);
  present = false;
  await assert.rejects(() => validateQuickReplyUses(db as never, 'conversation', 'user', 'Oi', [use]), /expirou ou não pertence/);
});
