import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alertView,
  bookedAheadLabel,
  bookedAheadWeekdays,
  chartScale,
  exportFileName,
  formatCompactCurrency,
  formatTick,
  managementHeading,
  moneyChangeNote,
  monthChange,
  monthNavigation,
  monthShort,
  pointsChangeNote,
  relativeChangeNote,
  resolveMonthParam,
} from '../src/components/gestao/gestao-data.ts';

test('compact currency for small, thousand and million values', () => {
  assert.equal(formatCompactCurrency(850), 'R$ 850');
  assert.equal(formatCompactCurrency(0), 'R$ 0');
  assert.equal(formatCompactCurrency(25000), 'R$ 25 mil');
  assert.equal(formatCompactCurrency(999_960), 'R$ 1 mi');
  assert.equal(formatCompactCurrency(1_240_000), 'R$ 1,2 mi');
  assert.equal(formatCompactCurrency(-4180), '−R$ 4,2 mil');
});

test('month param falls back to the current month outside the range', () => {
  const range = { currentMonth: '2026-10', firstMonth: '2026-03', lastMonth: '2027-10' };
  assert.equal(resolveMonthParam('2026-09', range), '2026-09');
  assert.equal(resolveMonthParam(null, range), '2026-10');
  assert.equal(resolveMonthParam('2026-02', range), '2026-10');
  assert.equal(resolveMonthParam('2027-11', range), '2026-10');
  assert.equal(resolveMonthParam('2026-13', range), '2026-10');
  assert.equal(resolveMonthParam('2027-10', { currentMonth: '2026-10' }), '2027-10');
});

test('arrows stop at the first month and 12 months ahead', () => {
  assert.deepEqual(monthNavigation('2026-03', '2026-03', '2027-10'), { previous: null, next: '2026-04' });
  assert.deepEqual(monthNavigation('2027-10', '2026-03', '2027-10'), { previous: '2027-09', next: null });
});

test('heading for the current, a past and a future month', () => {
  const base = { today: '2026-10-27', daysInMonth: 31 };
  assert.deepEqual(managementHeading({ ...base, month: '2026-10', isCurrent: true, daysElapsed: 27 }), {
    title: 'Outubro até agora', detail: '27 de 31 dias · fechamento previsto em', showForecast: true,
  });
  assert.equal(managementHeading({ ...base, month: '2026-09', isCurrent: false, daysElapsed: null, daysInMonth: 30 }).detail, 'Mês fechado · 30 dias');
  assert.equal(managementHeading({ ...base, month: '2026-11', isCurrent: false, daysElapsed: null }).title, 'Novembro de 2026');
});

test('KPI notes as in the canvas', () => {
  assert.equal(relativeChangeNote(96400, 88930, monthShort('2026-09')), '+8,4% vs set');
  assert.equal(relativeChangeNote(280, 252, ''), '+11,1%');
  assert.equal(relativeChangeNote(280, null, 'set'), null);
  assert.equal(relativeChangeNote(1200, 0, 'set'), null);
  assert.equal(monthChange(Number.NaN, 100), null);
  assert.equal(pointsChangeNote(68, 64, '2025'), '+4 pp vs 2025');
  assert.equal(moneyChangeNote(18), '+R$ 18');
  assert.equal(moneyChangeNote(-35), '−R$ 35');
  assert.equal(moneyChangeNote(null), null);
  assert.equal(monthShort('2025-10', '2026-10'), 'out/2025');
});

test('chart scale covers the highest day in three steps', () => {
  assert.deepEqual(chartScale(4900), { max: 6000, ticks: [6000, 4000, 2000, 0] });
  assert.deepEqual(chartScale(0), { max: 300, ticks: [300, 200, 100, 0] });
  assert.deepEqual(chartScale(7000).ticks.map(formatTick), ['7,5 mil', '5 mil', '2,5 mil', '0']);
});

test('booked-ahead calendar starts on today\'s weekday and labels month starts', () => {
  assert.deepEqual(bookedAheadWeekdays('2026-10-27'), ['ter', 'qua', 'qui', 'sex', 'sáb', 'dom', 'seg']);
  assert.equal(bookedAheadLabel('2026-10-27', 0), '27 out');
  assert.equal(bookedAheadLabel('2026-10-28', 1), '28');
  assert.equal(bookedAheadLabel('2026-11-01', 5), '1 nov');
});

test('attention alerts read like the canvas', () => {
  assert.deepEqual(alertView({ kind: 'weak-month', month: '2026-11', occupancy: 40, previousYearMonth: '2025-11', previousYearOccupancy: 52, difference: -12, threshold: 50, href: '/categoria' }),
    { key: 'weak-month', title: 'Novembro 12 pp abaixo de 2025', detail: '40% já reservado · ajustar tarifas', value: '−12 pp', tone: 'danger', href: '/categoria' });
  assert.equal(alertView({ kind: 'weak-month', month: '2026-11', occupancy: 38, previousYearMonth: null, previousYearOccupancy: null, difference: null, threshold: 50, href: '/categoria' }).title, 'Novembro abaixo de 50%');
  const overdue = alertView({ kind: 'overdue', amount: 4180, oldestCheckOut: '2026-10-18', reservations: [1, 2, 3].map((n) => ({ id: String(n), balance: 1, checkOut: '2026-10-18', clientName: 'x', roomNumber: n })) });
  assert.equal(overdue.title, 'R$ 4.180 vencidos em 3 reservas');
  assert.equal(overdue.detail, 'A mais antiga desde 18 out');
  const drop = alertView({ kind: 'rate-drop', categoryId: 'c', categoryName: 'Super Luxo', change: -35, averageDailyRate: 512, discountedReservations: 6, href: '/categoria' });
  assert.equal(drop.title, 'Diária do Super Luxo caiu R$ 35');
  assert.equal(drop.value, '−R$ 35');
  assert.equal(alertView({ kind: 'season', from: '2026-12-15', until: '2027-03-01', catalogName: null, soldShare: 42, href: '/categoria' }).title, 'Tarifa sazonal começa 15 dez');
  assert.equal(exportFileName('2026-10'), 'gestao-2026-10.csv');
});
