import test from 'node:test';
import assert from 'node:assert/strict';
import { priceRows, stayNights, stayOverview, stayTree, MAX_LISTED_NIGHTS } from '../src/components/reserva/resumo-data.ts';

// Caso real de 15/12/2026: 105 de 26 a 29/12; 123 com 4 pessoas dividido em 27/12 entre o 123 e o 131.
const group = [
  { id: 'a', roomLabel: '105', checkInDate: '2026-12-26 03:00:00+00', checkOutDate: '2026-12-29 03:00:00+00', status: 'Pendente', totalPrice: 1350, balanceDue: 1350, splitFromReservationId: null, people: 2, nights: 3 },
  { id: 'b', roomLabel: '123', checkInDate: '2026-12-26 03:00:00+00', checkOutDate: '2026-12-27 03:00:00+00', status: 'Pendente', totalPrice: 690, balanceDue: 690, splitFromReservationId: null, people: 4, nights: 1 },
  { id: 'c', roomLabel: '123', checkInDate: '2026-12-27 03:00:00+00', checkOutDate: '2026-12-29 03:00:00+00', status: 'Pendente', totalPrice: 900, balanceDue: 900, splitFromReservationId: 'b', people: 2, nights: 2 },
  { id: 'd', roomLabel: '131', checkInDate: '2026-12-27 03:00:00+00', checkOutDate: '2026-12-29 03:00:00+00', status: 'Pendente', totalPrice: 900, balanceDue: 900, splitFromReservationId: 'b', people: 2, nights: 2 },
];

test('as partes da divisão ficam abaixo da reserva de onde saíram, com a frase da divisão', () => {
  const tree = stayTree(group);
  assert.deepEqual(tree.map((node) => node.item.id), ['a', 'b']);
  assert.deepEqual(tree[1].parts.map((node) => node.item.id), ['c', 'd']);
  assert.equal(tree[1].splitText, 'Em 27/12 a estadia foi dividida: 2 pessoas ficam no 123 e 2 vão para o 131.');
  assert.equal(tree[0].splitText, null);
});

test('parte dividida de novo, pessoas que saem do hotel e origem fora do grupo', () => {
  const again = [...group, { id: 'e', roomLabel: '140', checkInDate: '2026-12-28', checkOutDate: '2026-12-29', status: 'Pendente', totalPrice: 450, balanceDue: 450, splitFromReservationId: 'd', people: 1, nights: 1 }];
  const tree = stayTree(again);
  assert.deepEqual(tree[1].parts[1].parts.map((node) => node.item.id), ['e']);
  assert.equal(tree[1].parts[1].splitText, 'Em 28/12 a estadia foi dividida: 1 pessoa vai para o 140 e 1 deixa o hotel.');
  const orphan = stayTree([{ ...group[2], splitFromReservationId: 'fora' }]);
  assert.deepEqual(orphan.map((node) => node.item.id), ['c']);
});

test('período da estadia inteira e quartos diferentes, sem contar cancelada', () => {
  assert.deepEqual(stayOverview(group), { period: '26/12 → 29/12', rooms: 3 });
  assert.deepEqual(stayOverview([...group, { ...group[0], id: 'x', roomLabel: '200', status: 'Cancelada', checkOutDate: '2027-01-05' }]).rooms, 3);
});

test('noites com o dia da semana do calendário do hotel', () => {
  assert.deepEqual(stayNights('2026-12-26 03:00:00+00', '2026-12-29 03:00:00+00'),
    [{ date: '26/12', weekday: 'sáb' }, { date: '27/12', weekday: 'dom' }, { date: '28/12', weekday: 'seg' }]);
  assert.deepEqual(stayNights('2026-12-31', '2027-01-01'), [{ date: '31/12', weekday: 'qui' }]);
});

const base = { rateType: 'couple', dailyRate: 450, priceSource: 'catalog', nights: 1, additionalDailyTotal: 240, additionalStayTotal: 0, subtotal: 690, discountAmount: 0, totalPrice: 690, mealPlan: 'breakfast' };
const adults = [
  { name: 'Bruno', age: 18, rule: { name: 'Verão — 12+ anos', minAge: 12, maxAge: 120 }, amount: 120, basis: 'per_daily' },
  { name: '', age: 18, rule: { name: 'Verão — 12+ anos', minAge: 12, maxAge: 120 }, amount: 120, basis: 'per_daily' },
];

test('preço com cada adicional, valor por diária e as datas', () => {
  const rows = priceRows(base, adults, '2026-12-26', '2026-12-27');
  assert.deepEqual(rows.map((row) => row.kind), ['base', 'guest', 'guest', 'perDaily', 'night']);
  assert.equal(rows[0].label, 'Diária casal · só café');
  assert.deepEqual([rows[1].label, rows[1].detail, rows[1].value], ['Bruno · 18 anos', '12+ anos', 120]);
  assert.equal(rows[2].label, 'Acompanhante 2 · 18 anos');
  assert.equal(rows[3].value, 690);
  assert.deepEqual([rows[4].label, rows[4].weekday, rows[4].value], ['26/12', 'sáb', 690]);
});

test('sem a lista por hóspede mostra a soma; sem adicionais, traço', () => {
  assert.deepEqual(priceRows(base, [], '2026-12-26', '2026-12-27')[1], { kind: 'line', label: 'Adicionais', value: 240 });
  assert.deepEqual(priceRows({ ...base, additionalDailyTotal: 0 }, [], '2026-12-26', '2026-12-27')[1], { kind: 'empty', label: 'Adicionais' });
});

test('estadia longa vira intervalo; pacote não lista datas; desconto negativo', () => {
  const long = priceRows({ ...base, additionalDailyTotal: 0, nights: MAX_LISTED_NIGHTS + 1 }, [], '2027-01-02', '2027-01-10');
  assert.deepEqual(long.at(-1), { kind: 'nightRange', label: '02/01 a 09/01 · × 8 diárias', value: 3600 });
  const pack = priceRows({ ...base, dailyRate: null, baseTotal: 2000, additionalDailyTotal: 0, nights: 3, ratePlan: { name: 'Réveillon', billingMode: 'package' } }, [], '2026-12-30', '2027-01-02');
  assert.deepEqual(pack.map((row) => row.kind), ['base']);
  assert.equal(pack[0].label, 'Pacote Réveillon · 3 noites · só café');
  assert.deepEqual(priceRows({ ...base, discountAmount: 50 }, adults, '2026-12-26', '2026-12-27').at(-1), { kind: 'line', label: 'Desconto', value: -50 });
});
