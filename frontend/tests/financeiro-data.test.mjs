import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDay, seasonPeriod, validateSeasonForm } from '../src/components/financeiro/financeiro-data.ts';

test('temporada: período e validação', () => {
  assert.equal(formatDay('2026-12-01'), '01/12/2026');
  assert.equal(seasonPeriod({ startsOn: '2026-12-01', endsOn: '2027-03-01' }), '01/12/2026 a 01/03/2027');
  assert.deepEqual(validateSeasonForm({ name: 'Verão', startsOn: '2026-12-01', endsOn: '2027-03-01' }), {});
  assert.deepEqual(Object.keys(validateSeasonForm({ name: '', startsOn: '', endsOn: '' })).sort(), ['endsOn', 'name', 'startsOn']);
  assert.match(validateSeasonForm({ name: 'X1', startsOn: '2027-03-01', endsOn: '2027-03-01' }).endsOn, /depois do início/);
});

test('despesa: valor em reais e validação do formulário', async () => {
  const { parseMoney, validateExpenseForm, expenseForm } = await import('../src/components/financeiro/expenses-data.ts');
  assert.equal(parseMoney('1.234,56'), 1234.56);
  assert.equal(parseMoney('R$ 500'), 500);
  assert.equal(parseMoney('99.9'), 99.9);
  assert.equal(parseMoney('0'), null);
  assert.equal(parseMoney('12,345'), null);
  const empty = validateExpenseForm(expenseForm(null, 's1'));
  assert.equal(empty.ok, false);
  assert.deepEqual(Object.keys(empty.errors).sort(), ['amount', 'category', 'dueDate', 'supplier']);
  const ok = validateExpenseForm({ ...expenseForm(null, 's1'), supplier: ' Padaria ', category: 'food_beverage', amount: '1.250,00', dueDate: '2026-12-10' });
  assert.deepEqual(ok, { ok: true, body: { seasonId: 's1', supplier: 'Padaria', category: 'food_beverage', description: '', invoiceDate: null, amount: 1250, dueDate: '2026-12-10', paidOn: null } });
});

test('barras por categoria e histórico das despesas', async () => {
  const { categoryBars } = await import('../src/components/financeiro/financeiro-data.ts');
  assert.deepEqual(categoryBars([{ category: 'a', total: 2000 }, { category: 'b', total: 500 }, { category: 'c', total: 1 }]).map((bar) => bar.width), [100, 25, 2]);
  assert.deepEqual(categoryBars([]), []);
  const { describeAuditEvent } = await import('../src/components/usuarios/usuarios-data.ts');
  const base = { id: '1', occurredAt: '', actor: null, target: { type: 'expense', id: 'e', name: null }, ip: null, userAgent: null };
  assert.match(describeAuditEvent({ ...base, action: 'expense_updated', details: { supplier: 'Mercado', changes: { paidOn: { before: null, after: '2026-12-09' }, amount: { before: 500, after: 520.5 } } } }),
    /^Mercado · Pago em: — → 09\/12\/2026 · Total: R\$\s?500,00 → R\$\s?520,50$/);
  assert.match(describeAuditEvent({ ...base, action: 'expense_voided', details: { supplier: 'Duplicada', amount: 300, reason: 'lançada duas vezes' } }), /^Duplicada · R\$\s?300,00 · “lançada duas vezes”$/);
  assert.equal(describeAuditEvent({ ...base, action: 'season_created', details: { name: 'Verão', startsOn: '2026-12-01', endsOn: '2027-03-01' } }), 'Verão · 01/12/2026 a 01/03/2027');
});
