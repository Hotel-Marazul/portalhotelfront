import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRules, rulesError } from '../src/components/regras/regras-data.ts';

test('rules drop empty fields and trim, keeping the order', () => {
  assert.deepEqual(cleanRules(['  Sem animais. ', '', '   ', 'Check-out até 12h.']), ['Sem animais.', 'Check-out até 12h.']);
});

test('rules follow the backend limits', () => {
  assert.equal(rulesError(['', ' ']), 'Deixe pelo menos uma regra.');
  assert.equal(rulesError(['ab']), 'Cada regra precisa de pelo menos 3 caracteres.');
  assert.equal(rulesError(['x'.repeat(301)]), 'Cada regra tem no máximo 300 caracteres.');
  assert.equal(rulesError(Array.from({ length: 31 }, (_, i) => `Regra ${i}`)), 'No máximo 30 regras.');
  assert.equal(rulesError(['Sem animais.', '']), null);
});
