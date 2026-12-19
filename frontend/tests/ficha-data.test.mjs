import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAskCheckInForm, canUseCheckInForm, checkInFormRequired, checkInFormStatus, companionLine, holderAddressLine, isArrivalWindow
} from '../src/components/ficha/ficha-data.ts';

// 19/12/2026 às 10h em Brasília (13h UTC).
const now = new Date('2026-12-19T13:00:00.000Z');
const arrivingToday = ['2026-12-19T17:00:00.000Z', '2026-12-22T15:00:00.000Z'];
const arrivingTomorrow = ['2026-12-20T17:00:00.000Z', '2026-12-22T15:00:00.000Z'];

test('ficha: a recepção pede a assinatura só na reserva confirmada, no dia da entrada', () => {
  assert.equal(isArrivalWindow(...arrivingToday, now), true, 'de manhã no dia da entrada já vale');
  assert.equal(canAskCheckInForm('Confirmada', ...arrivingToday, null, now), true);
  assert.equal(canAskCheckInForm('Confirmada', ...arrivingTomorrow, null, now), false);
  // Hospedado: pede enquanto a ficha não estiver assinada (check-in antes da ficha, "não assinou", dados mudaram).
  for (const state of ['none', 'declined', 'stale', 'pending']) {
    assert.equal(canAskCheckInForm('EmAndamento', ...arrivingToday, { state }, now), true, state);
  }
  assert.equal(canAskCheckInForm('EmAndamento', ...arrivingToday, { state: 'signed', signedAt: 'x' }, now), false);
  assert.equal(canAskCheckInForm('EmAndamento', ...arrivingToday, null, now), false, 'antes de carregar a situação');
  assert.equal(canAskCheckInForm('Concluída', ...arrivingToday, { state: 'none' }, now), false);
  // Chegou atrasado, um dia depois: ainda confirmado e ainda antes da saída.
  assert.equal(canAskCheckInForm('Confirmada', '2026-12-18T17:00:00.000Z', '2026-12-22T15:00:00.000Z', null, now), true);
  assert.equal(canAskCheckInForm('Confirmada', '2026-12-16T17:00:00.000Z', '2026-12-19T12:00:00.000Z', null, now), false, 'depois da saída');
});

test('ficha: o PDF existe do dia da entrada em diante', () => {
  assert.equal(canUseCheckInForm('Confirmada', ...arrivingTomorrow, now), false);
  assert.equal(canUseCheckInForm('Confirmada', ...arrivingToday, now), true);
  assert.equal(canUseCheckInForm('EmAndamento', ...arrivingTomorrow, now), true);
  assert.equal(canUseCheckInForm('Concluída', ...arrivingTomorrow, now), true);
  assert.equal(canUseCheckInForm('Cancelada', ...arrivingToday, now), false);
  assert.equal(canUseCheckInForm('Pendente', ...arrivingToday, now), false);
});

test('ficha: rótulos, endereço e acompanhantes', () => {
  assert.deepEqual(checkInFormStatus({ state: 'signed', signedAt: '2026-12-19T20:10:00.000Z' }, 'EmAndamento'), { text: 'Assinada em 19/12, 17:10', tone: 'ok' });
  assert.deepEqual(checkInFormStatus({ state: 'none' }, 'EmAndamento'), { text: 'Não assinada', tone: 'pending' });
  assert.deepEqual(checkInFormStatus({ state: 'pending', expiresAt: 'x' }, 'Confirmada'), { text: 'Aguardando assinatura', tone: 'pending' });
  assert.deepEqual(checkInFormStatus({ state: 'declined', reason: 'preferiu não assinar', declinedAt: 'x' }, 'EmAndamento'),
    { text: 'Titular não assinou', tone: 'pending', title: 'Motivo: preferiu não assinar' });
  assert.deepEqual(checkInFormStatus({ state: 'stale' }, 'Confirmada'), { text: 'Dados mudaram: assinar de novo', tone: 'pending' });
  assert.equal(checkInFormStatus({ state: 'stale' }, 'EmAndamento').tone, 'muted', 'depois do check-in o PDF segue assinado');
  assert.equal(checkInFormStatus(null, 'EmAndamento'), null);
  const holder = {
    address: 'Rua das Gaivotas, 10', neighborhood: 'Curumim', city: 'Capão da Canoa', state: 'RS', cep: '95555000',
    country: '', livesAbroad: false
  };
  assert.equal(holderAddressLine(holder), 'Rua das Gaivotas, 10, Curumim, Capão da Canoa — RS, CEP 95555-000');
  assert.equal(holderAddressLine({ ...holder, address: '', neighborhood: '', city: 'Montevidéu', state: '', cep: '', country: 'Uruguai', livesAbroad: true }), 'Montevidéu, Uruguai');
  assert.equal(companionLine({ name: 'Lia', age: 7, guardian: 'Filho(a) do titular' }), 'Lia · 7 anos · Filho(a) do titular');
  assert.equal(companionLine({ name: 'Bebê', age: 1, guardian: null }), 'Bebê · 1 ano');
  assert.equal(companionLine({ name: 'Pedro', age: null, guardian: null }), 'Pedro');
});

test('ficha: o 409 da ficha abre o diálogo; os outros 409 do check-in não', () => {
  const conflict = (details) => ({ response: { status: 409, data: { message: 'x', details } } });
  assert.equal(checkInFormRequired(conflict({ code: 'CHECK_IN_FORM_REQUIRED' })), true);
  assert.equal(checkInFormRequired(conflict({ code: 'ROOM_OCCUPIED' })), false);
  assert.equal(checkInFormRequired(conflict(undefined)), false, 'falta de dado do titular ou acompanhante');
  assert.equal(checkInFormRequired({ response: { status: 400, data: { details: { code: 'CHECK_IN_FORM_REQUIRED' } } } }), false);
  assert.equal(checkInFormRequired(new Error('rede')), false);
  assert.equal(checkInFormRequired(undefined), false);
});
