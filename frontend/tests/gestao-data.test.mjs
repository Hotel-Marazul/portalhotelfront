import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alertView,
  amountToReceive,
  bookedAheadLabel,
  bookedAheadWeekdays,
  chartScale,
  exportFileName,
  formatCompactCurrency,
  formatMonthChange,
  formatPointsChange,
  formatTick,
  managementHeading,
  moneyChangeNote,
  monthChange,
  monthHeading,
  monthNavigation,
  monthShort,
  occupancyBars,
  pointsChangeNote,
  relativeChangeNote,
  resolveMonthParam,
} from '../src/components/gestao/gestao-data.ts';

test('revenue of R$ 96.400 against R$ 88.900 reads "R$ 96,4 mil" and "+8,4% vs mês anterior"', () => {
  assert.equal(formatCompactCurrency(96400), 'R$ 96,4 mil');
  assert.equal(formatMonthChange(monthChange(96400, 88900)), '+8,4% vs mês anterior');
});

test('a drop uses the typographic minus and no change has no sign', () => {
  assert.equal(formatMonthChange(monthChange(80000, 100000)), '−20,0% vs mês anterior');
  assert.equal(formatMonthChange(monthChange(5000, 5000)), '0,0% vs mês anterior');
});

test('without revenue in the previous month there is no comparison', () => {
  assert.equal(monthChange(1200, 0), null);
  assert.equal(formatMonthChange(monthChange(1200, 0)), null);
  assert.equal(monthChange(Number.NaN, 100), null);
});

test('compact currency for small, thousand and million values', () => {
  assert.equal(formatCompactCurrency(850), 'R$ 850');
  assert.equal(formatCompactCurrency(0), 'R$ 0');
  assert.equal(formatCompactCurrency(25000), 'R$ 25 mil');
  assert.equal(formatCompactCurrency(999_960), 'R$ 1 mi');
  assert.equal(formatCompactCurrency(1_240_000), 'R$ 1,2 mi');
  assert.equal(formatCompactCurrency(-4180), '−R$ 4,2 mil');
});

test('to receive is revenue minus received, and may be negative', () => {
  assert.equal(amountToReceive(96400, 71200), 25200);
  assert.equal(amountToReceive(1000, 1500), -500);
});

test('occupancy change in percentage points', () => {
  assert.equal(formatPointsChange(68.2, 64.4), '+4 pp vs mês anterior');
  assert.equal(formatPointsChange(50, 61), '−11 pp vs mês anterior');
});

test('month heading from the hotel civil date', () => {
  assert.deepEqual(monthHeading('2026-10-27'), { month: 'outubro', title: 'Outubro de 2026', detail: 'dia 27 de 31' });
  assert.equal(monthHeading('2026-02-03').detail, 'dia 3 de 28');
  assert.equal(monthHeading(''), null);
});

test('occupancy bars keep the months the backend sent, in order, the last one being the current month', () => {
  const bars = occupancyBars([
    { mes: 'Mai', taxa: 41.5, quartoNoites: 360 },
    { mes: 'Jun', taxa: 55, quartoNoites: 460 },
    { mes: 'Jul', taxa: 82.3, quartoNoites: 710 },
    { mes: 'Ago', taxa: 77, quartoNoites: 665 },
    { mes: 'Set', taxa: 64.4, quartoNoites: 540 },
    { mes: 'Out', taxa: 68.2, quartoNoites: 590 },
  ]);
  assert.deepEqual(bars.map(b => b.label), ['Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out']);
  assert.deepEqual(bars.map(b => b.current), [false, false, false, false, false, true]);
  assert.equal(bars[2].height, 82.3);
});

test('occupancy bars do not invent missing months', () => {
  assert.deepEqual(occupancyBars([{ mes: 'Out', taxa: 120, quartoNoites: 10 }]).map(b => [b.label, b.height, b.current]), [['Out', 100, true]]);
  assert.deepEqual(occupancyBars(undefined), []);
  assert.deepEqual(occupancyBars([]), []);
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
