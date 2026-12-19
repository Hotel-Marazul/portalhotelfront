import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageOnDate, companionIdentityLine, companionPayload, guestToForm, isCompanionCheckInError, pricingGuest,
} from '../src/components/reserva/acompanhantes-data.ts';

test('a idade sai do nascimento na data de entrada', () => {
  assert.equal(ageOnDate('2018-12-20', '2026-12-19'), 7);
  assert.equal(ageOnDate('2018-12-20', '2026-12-20'), 8);
  assert.equal(ageOnDate('2027-01-01', '2026-12-20'), null);
  assert.equal(ageOnDate('', '2026-12-20'), null);
});

test('o CPF mascarado volta como veio; vínculo e autorização só para menor', () => {
  const lia = guestToForm({ id: 'g1', reservationId: 'r', name: 'Lia', age: 8, birthDate: '2018-01-01', cpf: '***.***.***-25',
    document: '', guardian: 'authorized', authorization: { checkedAt: '2026-12-14T10:00:00Z', checkedBy: 'Recepção' }, pricingRuleId: 'p' });
  assert.deepEqual(companionPayload(lia), { id: 'g1', name: 'Lia', age: 8, pricingRuleId: 'p', birthDate: '2018-01-01',
    cpf: '***.***.***-25', document: '', guardian: 'authorized', authorizationChecked: true });
  const adult = companionPayload({ ...lia, age: 30, guardian: 'authorized' });
  assert.equal(adult.guardian, null);
  assert.equal(adult.authorizationChecked, false);
  assert.deepEqual(pricingGuest(lia), { name: 'Lia', age: 8, birthDate: '2018-01-01', pricingRuleId: 'p' });
});

test('a leitura diz o que falta e quem conferiu a autorização', () => {
  assert.equal(companionIdentityLine({ name: 'Teo', age: 4, pricingRuleId: null, birthDate: '2022-03-05', document: 'Certidão 9' }),
    'nasc. 05/03/2022 · Certidão 9 · vínculo pendente');
  assert.equal(companionIdentityLine({ name: 'Lia', age: 8, pricingRuleId: null, cpf: '***.***.***-25', guardian: 'authorized',
    authorization: { checkedAt: 'x', checkedBy: 'Recepção' } }), 'CPF ***.***.***-25 · Com autorização dos pais · autorização conferida por Recepção');
  assert.equal(companionIdentityLine({ name: 'Ana', age: 35, pricingRuleId: null }), 'documento pendente');
});

test('erro do check-in que leva à aba Hóspedes', () => {
  assert.ok(isCompanionCheckInError('Informe o CPF ou outro documento de Lia antes do check-in.'));
  assert.ok(isCompanionCheckInError('Confira a autorização dos pais de Lia antes do check-in.'));
  assert.ok(!isCompanionCheckInError('Preencha preço, alimentação e ocupação antes do check-in.'));
});

test('falta de CEP ou país do titular leva ao cadastro, não à aba Hóspedes', async () => {
  const { isHolderCheckInError } = await import('../src/components/reserva/acompanhantes-data.ts');
  const cep = 'Informe o CEP do titular no cadastro do hóspede antes do check-in (ou marque que mora fora do Brasil).';
  assert.ok(isHolderCheckInError(cep));
  assert.ok(isHolderCheckInError('Informe o país do titular no cadastro do hóspede antes do check-in.'));
  assert.ok(!isCompanionCheckInError(cep));
  assert.ok(!isHolderCheckInError('Informe o CPF ou outro documento de Lia antes do check-in.'));
});

test('pendências do acompanhante saem todas de uma vez', async () => {
  const { companionMissing } = await import('../src/components/reserva/acompanhantes-data.ts');
  const empty = { name: '', age: 30, pricingRuleId: null };
  assert.deepEqual(companionMissing(empty, '2026-12-20'), ['nome', 'nascimento', 'documento']);
  const adult = { name: 'Ana Lima', age: 30, pricingRuleId: null, birthDate: '1990-01-01', document: 'RG 123' };
  assert.deepEqual(companionMissing(adult, '2026-12-20'), []);
  const kid = { name: 'João', age: 12, pricingRuleId: null, birthDate: '2014-05-09', cpf: '' , document: 'Certidão 1' };
  assert.deepEqual(companionMissing(kid, '2026-12-20'), ['vínculo']);
  assert.deepEqual(companionMissing({ ...kid, guardian: 'authorized' }, '2026-12-20'), ['autorização']);
  assert.deepEqual(companionMissing({ ...kid, guardian: 'authorized', authorizationChecked: true }, '2026-12-20'), []);
  // Sem nascimento, a idade da reserva já diz que é menor.
  assert.deepEqual(companionMissing({ name: 'Lia', age: 8, pricingRuleId: null }, '2026-12-20'), ['nascimento', 'documento', 'vínculo']);
  // O nascimento manda: fez 18 antes da entrada, não pede vínculo.
  assert.deepEqual(companionMissing({ ...kid, age: 17, birthDate: '2008-12-01' }, '2026-12-20'), []);
});

test('pendências do titular e a primeira pessoa a completar', async () => {
  const { holderMissing, firstPendingPerson } = await import('../src/components/reserva/acompanhantes-data.ts');
  assert.deepEqual(holderMissing({ cep: '', livesAbroad: false, country: '' }), ['CEP']);
  assert.deepEqual(holderMissing({ cep: '95555-000', livesAbroad: false, country: '' }), []);
  assert.deepEqual(holderMissing({ cep: '', livesAbroad: true, country: '' }), ['país']);
  assert.deepEqual(holderMissing({ cep: '', livesAbroad: true, country: 'Uruguai' }), []);
  assert.equal(firstPendingPerson(['CEP'], [['nome']]), 'holder');
  assert.equal(firstPendingPerson([], [[], ['vínculo']]), 1);
  assert.equal(firstPendingPerson(null, [[], []]), null);
});
