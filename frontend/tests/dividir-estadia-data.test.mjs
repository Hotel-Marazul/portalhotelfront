import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOLDER_KEY, buildSplitBody, canSplitStay, initialSplitState, orphanSide, previewTotal, shortDate, shortPeriod,
  sideGuests, splitDateBounds, splitPeople,
} from '../src/components/reserva/dividir-estadia-data.ts';

const reservation = (over = {}) => ({
  id: 'r1', version: 3, clientId: 'c-holder', status: 'Confirmada', detailsPending: false,
  checkInDate: '2026-12-24', checkOutDate: '2026-12-28',
  client: { id: 'c-holder', name: 'Ana Souza', cpf: '' },
  guests: [{ id: 'g1', name: 'Bruno' }, { id: 'g2', name: 'Carla' }],
  pricing: { priceSource: 'catalog', dailyRate: 500 },
  ...over,
});

const state = (over = {}) => ({ ...initialSplitState(reservation()), ...over });

test('botão: status aberto, sem dados pendentes, sem pacote, duas pessoas e mais de uma noite', () => {
  assert.equal(canSplitStay(reservation(), 'receptionist'), true);
  assert.equal(canSplitStay(reservation({ status: 'EmAndamento' }), 'admin'), true);
  assert.equal(canSplitStay(reservation({ status: 'Concluída' }), 'admin'), false);
  assert.equal(canSplitStay(reservation({ status: 'Cancelada' }), 'admin'), false);
  assert.equal(canSplitStay(reservation({ detailsPending: true }), 'admin'), false);
  assert.equal(canSplitStay(reservation({ guests: [] }), 'admin'), false);
  assert.equal(canSplitStay(reservation({ pricing: { priceSource: 'catalog', dailyRate: null, ratePlan: { billingMode: 'package' } } }), 'admin'), false);
  assert.equal(canSplitStay(reservation({ checkOutDate: '2026-12-25' }), 'admin'), false);
  assert.equal(canSplitStay(reservation(), null), false);
});

test('a data vai do dia seguinte à entrada até a véspera da saída', () => {
  assert.deepEqual(splitDateBounds('2026-12-24', '2026-12-28'), { min: '2026-12-25', max: '2026-12-27', initial: '2026-12-25' });
  assert.deepEqual(splitDateBounds('2026-12-31', '2027-01-02'), { min: '2027-01-01', max: '2027-01-01', initial: '2027-01-01' });
  assert.equal(splitDateBounds('2026-12-24', '2026-12-25'), null);
  assert.equal(state().splitDate, '2026-12-25');
});

test('formato curto das datas', () => {
  assert.equal(shortDate('2026-12-26'), '26/12');
  assert.equal(shortPeriod('2026-12-26', '2026-12-27'), '26/12 → 27/12');
  assert.equal(shortDate('2026-12-26T03:00:00.000Z'), '26/12');
  assert.equal(shortDate('2026-12-26 15:00:00+00'), '26/12');
});

test('pessoas: titular primeiro, depois os acompanhantes', () => {
  assert.deepEqual(splitPeople(reservation()).map((p) => [p.key, p.name, p.isHolder]), [
    [HOLDER_KEY, 'Ana Souza', true], ['g1', 'Bruno', false], ['g2', 'Carla', false],
  ]);
});

test('lado sem titular: quem fica se o titular muda; quem muda de quarto se o titular fica; ninguém se sai do hotel', () => {
  assert.equal(orphanSide(true, { kind: 'leave' }), 'stay');
  assert.equal(orphanSide(true, { kind: 'room', roomId: 'x' }), 'stay');
  assert.equal(orphanSide(false, { kind: 'room', roomId: 'x' }), 'move');
  assert.equal(orphanSide(false, { kind: 'leave' }), null);
  assert.deepEqual(sideGuests(reservation().guests, ['g2'], 'move').map((g) => g.id), ['g2']);
  assert.deepEqual(sideGuests(reservation().guests, ['g2'], 'stay').map((g) => g.id), ['g1']);
});

test('sai do hotel com o titular ficando: corpo sem newHolder', () => {
  const result = buildSplitBody(state({ moving: ['g2'], destination: { kind: 'leave' } }), reservation());
  assert.deepEqual(result, { body: {
    version: 3, splitDate: '2026-12-25', holderMoves: false, movingGuestIds: ['g2'], destination: { kind: 'leave' }, prices: {},
  } });
});

test('casal muda de quarto: o titular vai junto e quem fica precisa de titular', () => {
  const base = state({ moving: [HOLDER_KEY, 'g1'], destination: { kind: 'room', roomId: 'room-2' } });
  assert.deepEqual(buildSplitBody(base, reservation()), { error: 'Escolha o titular de quem fica.' });
  assert.deepEqual(buildSplitBody({ ...base, newHolderGuestId: 'g1' }, reservation()), { error: 'Escolha o titular de quem fica.' });
  assert.deepEqual(buildSplitBody({ ...base, newHolderGuestId: 'g2' }, reservation()), { error: 'Ligue o titular de quem fica a um cadastro de hóspede.' });
  assert.match(buildSplitBody({ ...base, newHolderGuestId: 'g2', newHolderClientId: 'c-holder' }, reservation()).error, /outra pessoa/);
  const ok = buildSplitBody({ ...base, newHolderGuestId: 'g2', newHolderClientId: 'c-carla' }, reservation());
  assert.deepEqual(ok.body.newHolder, { clientId: 'c-carla', guestId: 'g2' });
  assert.equal(ok.body.holderMoves, true);
  assert.deepEqual(ok.body.movingGuestIds, ['g1']);
});

test('validação: data fora do intervalo, ninguém muda, todos mudam, sem destino', () => {
  assert.match(buildSplitBody(state({ splitDate: '2026-12-28', moving: ['g1'], destination: { kind: 'leave' } }), reservation()).error, /25\/12 e 27\/12/);
  assert.deepEqual(buildSplitBody(state({ destination: { kind: 'leave' } }), reservation()), { error: 'Marque quem muda.' });
  assert.deepEqual(buildSplitBody(state({ moving: [HOLDER_KEY, 'g1', 'g2'], destination: { kind: 'leave' } }), reservation()), { error: 'Alguém precisa ficar no quarto.' });
  assert.deepEqual(buildSplitBody(state({ moving: ['g1'] }), reservation()), { error: 'Escolha para onde vai quem muda.' });
});

test('diária manual: valores iguais não vão no corpo; valor trocado exige motivo', () => {
  const manual = reservation({ pricing: { priceSource: 'manual', dailyRate: 900 } });
  const start = { ...initialSplitState(manual), moving: ['g2'], destination: { kind: 'leave' } };
  assert.deepEqual(start.prices, { original: '900.00', stay: '900.00', move: '900.00', reason: '' });
  assert.deepEqual(buildSplitBody(start, manual).body.prices, {});
  const changed = { ...start, prices: { ...start.prices, stay: '700' } };
  assert.deepEqual(buildSplitBody(changed, manual), { error: 'Informe o motivo do ajuste.' });
  assert.deepEqual(buildSplitBody({ ...changed, prices: { ...changed.prices, reason: 'Quarto menor' } }, manual).body.prices, {
    stay: { dailyRateOverride: 700, priceOverrideReason: 'Quarto menor' },
  });
  assert.deepEqual(buildSplitBody({ ...start, prices: { ...start.prices, original: '0' } }, manual), { error: 'Informe uma diária maior que zero.' });
});

test('total da prévia soma original e partes', () => {
  const piece = (role, totalPrice) => ({ role, pricing: { totalPrice } });
  assert.equal(previewTotal({ original: piece('original', 1000.1), parts: [piece('stay', 500.2), piece('move', 300)] }), 1800.3);
});
