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
