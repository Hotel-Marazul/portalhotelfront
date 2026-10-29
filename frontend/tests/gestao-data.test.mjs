import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alertView,
  bookedAheadLabel,
  bookedAheadWeekdays,
  calendarWeeks,
  chartTitle,
  chartScale,
  exportFileName,
  formatCompactCurrency,
  formatPeriod,
  groupAxisLabel,
  formatTick,
  moneyChangeNote,
  monthChange,
  monthShort,
  periodHeading,
  periodPresets,
  pointsChangeNote,
  previousPeriodLabel,
  relativeChangeNote,
  resolvePeriodParams,
} from '../src/components/gestao/gestao-data.ts';

test('compact currency for small, thousand and million values', () => {
  assert.equal(formatCompactCurrency(850), 'R$ 850');
  assert.equal(formatCompactCurrency(0), 'R$ 0');
  assert.equal(formatCompactCurrency(25000), 'R$ 25 mil');
  assert.equal(formatCompactCurrency(999_960), 'R$ 1 mi');
  assert.equal(formatCompactCurrency(1_240_000), 'R$ 1,2 mi');
  assert.equal(formatCompactCurrency(-4180), '−R$ 4,2 mil');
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
  assert.equal(exportFileName('2026-10-01', '2026-10-15'), 'gestao-2026-10-01-a-2026-10-15.csv');
});

test('period from the URL, the old ?mes= link, and the fallback to the current month', () => {
  const today = '2026-10-29';
  assert.deepEqual(resolvePeriodParams({ de: '2026-10-01', ate: '2026-10-15' }, today), { from: '2026-10-01', to: '2026-10-15' });
  assert.deepEqual(resolvePeriodParams({ mes: '2026-09' }, today), { from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(resolvePeriodParams({}, today), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(resolvePeriodParams({ de: '2026-10-15', ate: '2026-10-01' }, today), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(resolvePeriodParams({ de: '2025-01-01', ate: '2026-02-01' }, today), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(resolvePeriodParams({ de: '2026-02-30', ate: '2026-03-01' }, today), { from: '2026-10-01', to: '2026-10-31' });
});

test('presets as in the picker', () => {
  assert.deepEqual(periodPresets('2026-10-29').map((preset) => [preset.label, preset.from, preset.to]), [
    ['Este mês', '2026-10-01', '2026-10-31'],
    ['Mês passado', '2026-09-01', '2026-09-30'],
    ['Últimos 30 dias', '2026-09-30', '2026-10-29'],
    ['Este ano', '2026-01-01', '2026-12-31'],
  ]);
});

test('period label and heading', () => {
  assert.equal(formatPeriod('2026-10-01', '2026-10-31'), '1 out – 31 out 2026');
  assert.equal(formatPeriod('2025-12-15', '2026-01-10'), '15 dez 2025 – 10 jan 2026');
  const base = { today: '2026-10-27' };
  assert.deepEqual(periodHeading({ ...base, from: '2026-10-01', to: '2026-10-31', days: 31, includesToday: true, daysElapsed: 27 }),
    { title: 'Outubro até agora', detail: '27 de 31 dias · fechamento previsto em', showForecast: true });
  assert.equal(periodHeading({ ...base, from: '2026-09-01', to: '2026-09-30', days: 30, includesToday: false, daysElapsed: null }).detail, 'Mês fechado · 30 dias');
  assert.equal(periodHeading({ ...base, from: '2026-09-01', to: '2026-09-15', days: 15, includesToday: false, daysElapsed: null }).title, '1 set – 15 set 2026');
  assert.equal(periodHeading({ ...base, from: '2026-11-01', to: '2026-11-30', days: 30, includesToday: false, daysElapsed: null }).detail, 'Só noites já reservadas');
  assert.equal(periodHeading({ ...base, from: '2026-01-01', to: '2026-12-31', days: 365, includesToday: true, daysElapsed: 300 }).title, '2026 até agora');
  assert.deepEqual(periodHeading({ ...base, from: '2025-01-01', to: '2025-12-31', days: 365, includesToday: false, daysElapsed: null }),
    { title: '2025', detail: 'Ano fechado · 365 dias', showForecast: false });
});

test('comparison label, chart title and axis labels', () => {
  assert.equal(previousPeriodLabel({ from: '2026-09-01', to: '2026-09-30' }, '2026-10-01'), 'set');
  assert.equal(previousPeriodLabel({ from: '2026-09-16', to: '2026-09-30' }, '2026-10-01'), 'período anterior');
  assert.equal(chartTitle('week'), 'Receita por semana');
  assert.equal(groupAxisLabel({ start: '2026-10-08' }, 'day', 7, true), '8');
  assert.equal(groupAxisLabel({ start: '2026-10-09' }, 'day', 8, true), '');
  assert.equal(groupAxisLabel({ start: '2026-03-01' }, 'month', 2, false), 'mar');
});

test('picker calendar weeks start on Sunday', () => {
  const weeks = calendarWeeks('2026-10');
  assert.deepEqual(weeks[0], [null, null, null, null, '2026-10-01', '2026-10-02', '2026-10-03']);
  assert.equal(weeks.flat().filter(Boolean).length, 31);
  assert.ok(weeks.every((week) => week.length === 7));
});
