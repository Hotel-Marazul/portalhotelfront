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
