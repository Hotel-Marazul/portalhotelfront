import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGuests, clientPayload, excludedRoomsMessage, extraBedsLabel, formatDocument, manualRateLabel, groupRooms, hasPriceAdjustment,
  parsePriceAdjustment, peopleSummary, periodError, validateClientForm, emptyClientForm,
} from '../src/components/nova-reserva/nova-reserva-data.ts';

const room = (number, capacity, categoryId = 'std', type = 'Standard', couplePrice = 473) =>
  ({ id: `r${number}`, number, displayNumber: String(number), type, capacity, categoryId, couplePrice });

test('grupo de cinco: quartos até 2 pessoas a menos entram com colchão; o 102 sai e a tela diz por quê', () => {
  const rooms = [room(106, 3), room(102, 2), room(104, 4, 'lux', 'Luxo', 495), room(108, 5)];
  const { groups, excluded } = groupRooms(rooms, 5, { lux: 'Luxo', std: 'Standard' });
  assert.deepEqual(groups.map((g) => [g.name, g.couplePrice, g.rooms.map((r) => [r.number, r.extraBeds ?? 0])]),
    [['Luxo', 495, [[104, 1]]], ['Standard', 473, [[106, 2], [108, 0]]]]);
  assert.equal(excludedRoomsMessage(excluded), 'O 102 não aparece porque comporta só 2 pessoas, mais 2 em colchão.');
  assert.equal(extraBedsLabel(1), '+1 colchão');
  assert.equal(extraBedsLabel(2), '+2 colchões');
});

test('vários quartos de fora são agrupados pela capacidade', () => {
  const { excluded } = groupRooms([room(101, 1), room(102, 2), room(103, 2)], 5);
  assert.equal(excludedRoomsMessage(excluded), 'O 101 não aparece porque comporta só 1 pessoa, mais 2 em colchão. Os quartos 102 e 103 não aparecem porque comportam só 2 pessoas, mais 2 em colchão.');
  assert.equal(excludedRoomsMessage([]), '');
});

test('acompanhantes: adultos primeiro, nomes pendentes ficam vazios e regra vazia vira null', () => {
  const guests = buildGuests([
    { kind: 'child', name: '', age: 4, pricingRuleId: '' },
    { kind: 'adult', name: ' ', age: 0, pricingRuleId: null },
    { kind: 'adult', name: 'Marcos Lima', age: 0, pricingRuleId: 'rule' },
  ]);
  assert.deepEqual(guests, [
    { name: '', age: 18, pricingRuleId: null },
    { name: 'Marcos Lima', age: 18, pricingRuleId: 'rule' },
    { name: '', age: 4, pricingRuleId: null },
  ]);
  assert.deepEqual(buildGuests([{ kind: 'child', name: '', age: 4, pricingRuleId: null }]), buildGuests([{ kind: 'child', name: '', age: 4, pricingRuleId: null }]));
});

test('resumo de pessoas conta o cliente como adulto', () => {
  assert.equal(peopleSummary([]), '1 adulto');
  assert.equal(peopleSummary([{ kind: 'adult', name: '', age: 0, pricingRuleId: null }, { kind: 'child', name: '', age: 4, pricingRuleId: null }]), '2 adultos + criança (4)');
  assert.equal(peopleSummary([{ kind: 'child', name: '', age: 4, pricingRuleId: null }, { kind: 'child', name: '', age: 7, pricingRuleId: null }]), '1 adulto + 2 crianças (4 e 7)');
});

test('cadastro mínimo: nome e telefone; CPF e e-mail opcionais, mas válidos quando preenchidos', () => {
  assert.deepEqual(validateClientForm({ ...emptyClientForm, fullName: 'Patrícia Gomes', fone: '(41) 99620-1187' }), {});
  const errors = validateClientForm({ ...emptyClientForm, fullName: 'Pa', fone: '123', cpf: '11111111111', email: 'x@' });
  assert.deepEqual(Object.keys(errors).sort(), ['cpf', 'email', 'fone', 'fullName']);
  assert.deepEqual(validateClientForm({ ...emptyClientForm, fullName: 'Ana Souza', fone: '41999990000', cpf: '***.***.***-12' }, 'editar'), {});
});

test('payload: CPF em dígitos na criação; na edição, vazio ou mascarado não vai', () => {
  const form = { ...emptyClientForm, fullName: ' Ana Souza ', fone: '41999990000', cpf: '529.982.247-25' };
  assert.equal(clientPayload(form).cpf, '52998224725');
  assert.equal(clientPayload(form).fullName, 'Ana Souza');
  assert.equal(clientPayload({ ...form, cpf: '' }).cpf, '');
  assert.equal('cpf' in clientPayload({ ...form, cpf: '***.***.***-25' }, 'editar'), false);
  assert.equal('cpf' in clientPayload({ ...form, cpf: '' }, 'editar'), false);
  assert.equal(formatDocument('52998224725'), '529.982.247-25');
  assert.equal(formatDocument('***.***.***-25'), '***.***.***-25');
});

test('endereço: opcional, aparado, UF em maiúsculas e com duas letras', () => {
  const form = { ...emptyClientForm, fullName: 'Ana Souza', fone: '41999990000', address: ' Rua das Flores, 10 ', city: ' Curitiba ', state: ' pr ', profession: ' Professora ' };
  assert.deepEqual(validateClientForm(form), {});
  const payload = clientPayload(form);
  assert.deepEqual([payload.address, payload.city, payload.state, payload.profession], ['Rua das Flores, 10', 'Curitiba', 'PR', 'Professora']);
  assert.equal(emptyClientForm.profession, '');
  assert.deepEqual([clientPayload({ ...form, address: '', city: '', state: '' }).state], ['']);
  assert.equal(validateClientForm({ ...form, state: 'Paraná' }).state, 'UF deve ter duas letras.');
});

test('ajuste manual exige motivo quando há diária ou desconto', () => {
  const none = { dailyRateOverride: '', discountAmount: '', priceOverrideReason: '' };
  assert.equal(hasPriceAdjustment(none), false);
  assert.deepEqual(parsePriceAdjustment(none), { error: null });
  assert.deepEqual(parsePriceAdjustment({ ...none, discountAmount: '0' }), { error: null, discountAmount: 0 });
  assert.equal(parsePriceAdjustment({ ...none, dailyRateOverride: '450' }).error, 'Informe o motivo do ajuste manual de preço.');
  assert.equal(parsePriceAdjustment({ ...none, discountAmount: '50' }).error, 'Informe o motivo do ajuste manual de preço.');
  assert.equal(parsePriceAdjustment({ ...none, dailyRateOverride: '0' }).error, 'Informe uma diária válida.');
  assert.equal(parsePriceAdjustment({ ...none, discountAmount: '-1' }).error, 'Informe um desconto válido.');
  assert.deepEqual(parsePriceAdjustment({ dailyRateOverride: '450,50', discountAmount: '', priceOverrideReason: ' cliente antigo ' }),
    { error: null, dailyRateOverride: 450.5, priceOverrideReason: 'cliente antigo' });
});

test('check-out antes ou no dia do check-in é erro', () => {
  assert.equal(periodError('2026-12-20', '2026-12-20'), 'O check-out deve ser posterior ao check-in.');
  assert.equal(periodError('2026-12-20', '2026-12-19'), 'O check-out deve ser posterior ao check-in.');
  assert.equal(periodError('2026-12-20', '2026-12-25'), null);
  assert.equal(periodError(null, '2026-12-25'), null);
});

test('diária ao lado dos quartos segue tarifa, alimentação e ocupação', async () => {
  const { groupDailyRate } = await import('../src/components/nova-reserva/nova-reserva-data.ts');
  const standard = { id: 'std', name: 'Standard', couplePrice: 430, halfBoardPrice: 530, singlePrice: 258, singleHalfBoardPrice: 318 };
  const luxo = { id: 'lux', name: 'Luxo', couplePrice: 450, halfBoardPrice: 550, singlePrice: null, singleHalfBoardPrice: null };
  assert.deepEqual(groupDailyRate(standard, { mealPlan: 'breakfast', single: false }), { amount: 430, occupancy: 'couple' });
  assert.deepEqual(groupDailyRate(standard, { mealPlan: 'half_board', single: true }), { amount: 318, occupancy: 'single' });
  assert.deepEqual(groupDailyRate(luxo, { mealPlan: 'half_board', single: true }), { amount: 550, occupancy: 'single' });
  const planRates = [{ categoryId: 'std', mealPlan: 'half_board', occupancy: 'couple', amount: 583 }];
  assert.deepEqual(groupDailyRate(standard, { mealPlan: 'half_board', single: false, planRates }), { amount: 583, occupancy: 'couple' });
  assert.deepEqual(groupDailyRate(luxo, { mealPlan: 'half_board', single: false, planRates }), { amount: null, occupancy: 'couple' });
});

test('valor manual: diária total do quarto, ou total do pacote', () => {
  assert.equal(manualRateLabel(), 'Diária total do quarto');
  assert.equal(manualRateLabel('daily'), 'Diária total do quarto');
  assert.equal(manualRateLabel('package'), 'Total do pacote');
});

test('quarto extra do grupo: corpo do quarto com ocupação, tarifa e diária total', async () => {
  const { emptyExtraRoom, extraRoomPayload } = await import('../src/components/nova-reserva/nova-reserva-data.ts');
  const room = { ...emptyExtraRoom(), roomId: 'r106', ratePlan: { id: 'natal', version: 2 },
    companions: [{ kind: 'adult', name: '', age: 18, pricingRuleId: null }, { kind: 'child', name: '', age: 7, pricingRuleId: null }],
    adjustment: { dailyRateOverride: '900', discountAmount: '', priceOverrideReason: ' folha ' } };
  assert.deepEqual(extraRoomPayload(room), { error: null, body: {
    roomId: 'r106', mealPlan: 'breakfast', ratePlanId: 'natal', ratePlanVersion: 2,
    guests: [{ name: '', age: 18, pricingRuleId: null }, { name: '', age: 7, pricingRuleId: null }],
    dailyRateOverride: 900, priceOverrideReason: 'folha',
  } });
  assert.equal(extraRoomPayload({ ...room, adjustment: { ...room.adjustment, priceOverrideReason: '' } }).error, 'Informe o motivo do ajuste manual de preço.');
  assert.equal(extraRoomPayload(emptyExtraRoom()).body.ratePlanId, null);
});

test('CEP: máscara, 8 dígitos, preenchimento e quem mora fora do Brasil', async () => {
  const { formatCep, cepFields } = await import('../src/components/nova-reserva/nova-reserva-data.ts');
  assert.equal(formatCep('88010001'), '88010-001');
  assert.equal(formatCep('880'), '880');
  assert.equal(formatCep('88010-0019'), '88010-001');
  const base = { ...emptyClientForm, fullName: 'Ana Souza', fone: '41999990000' };
  assert.equal(validateClientForm({ ...base, cep: '8801' }).cep, 'CEP deve ter 8 dígitos.');
  assert.deepEqual(validateClientForm({ ...base, cep: '88010-001' }), {});
  assert.deepEqual(cepFields({ cep: '88010001', street: 'Rua Felipe Schmidt', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC' }),
    { address: 'Rua Felipe Schmidt', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC' });
  // CEP de cidade inteira vem sem rua: a rua digitada fica.
  assert.deepEqual(cepFields({ cep: '88780000', street: '', neighborhood: '', city: 'Imbituba', state: 'SC' }), { city: 'Imbituba', state: 'SC' });
  assert.equal(clientPayload({ ...base, cep: '88010-001' }).cep, '88010001');
  const abroad = clientPayload({ ...base, livesAbroad: true, cep: '88010001', state: 'BA', country: ' Argentina ' });
  assert.deepEqual([abroad.cep, abroad.state, abroad.country, abroad.livesAbroad], ['', '', 'Argentina', true]);
  assert.deepEqual(validateClientForm({ ...base, livesAbroad: true, state: 'Buenos Aires' }), {});
});

test('summary labels each paying companion with age and the rule range', async () => {
  const { additionalGuestLabel } = await import('../src/components/nova-reserva/nova-reserva-data.ts');
  assert.deepEqual(additionalGuestLabel({ name: 'Ana', age: 10, rule: { minAge: 6, maxAge: 11 } }, 0), { title: 'Ana · 10 anos', range: '6 a 11 anos' });
  assert.deepEqual(additionalGuestLabel({ name: ' ', age: 1, rule: { minAge: 0, maxAge: 2 } }, 2), { title: 'Acompanhante 3 · 1 ano', range: '0 a 2 anos' });
  assert.deepEqual(additionalGuestLabel({ name: 'João', age: 40, rule: { minAge: 12, maxAge: 120 } }, 0), { title: 'João · 40 anos', range: '12+ anos' });
  assert.deepEqual(additionalGuestLabel({ name: 'Bia', age: null, rule: null }, 0), { title: 'Bia', range: '' });
});
