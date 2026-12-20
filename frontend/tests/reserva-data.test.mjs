import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditEntry, canCancel, canEdit, defaultPaymentStage, financialSummary, needsBalanceWarning, nextStep,
  parseMoneyInput, progressSteps, reversibleAmount, validatePaymentAmount, validateReservationEdit, validateReversal,
} from '../src/components/reserva/reserva-data.ts';

test('a faixa de andamento marca os passos feitos, o atual e os que faltam', () => {
  assert.deepEqual(progressSteps('EmAndamento').map(s => s.state), ['done', 'done', 'current', 'todo']);
  assert.deepEqual(progressSteps('Pendente').map(s => s.state), ['current', 'todo', 'todo', 'todo']);
  assert.deepEqual(progressSteps('Concluida').map(s => s.state), ['done', 'done', 'done', 'current']);
  assert.deepEqual(progressSteps('Cancelada').map(s => s.state), ['todo', 'todo', 'todo', 'todo']);
  assert.deepEqual(progressSteps('Pendente').map(s => s.label), ['Pendente', 'Confirmada', 'Hospedada', 'Concluída']);
});

test('o próximo passo segue a máquina de estados; cancelar e editar só onde o backend aceita', () => {
  assert.equal(nextStep('Pendente').target, 'Confirmada');
  assert.equal(nextStep('Confirmada').label, 'Iniciar hospedagem');
  assert.equal(nextStep('EmAndamento').target, 'Concluída');
  assert.equal(nextStep('Concluída'), null);
  assert.equal(nextStep('Cancelada'), null);
  assert.ok(canCancel('Pendente') && canCancel('Confirmada'));
  assert.ok(!canCancel('EmAndamento') && !canCancel('Concluída'));
  assert.ok(canEdit('EmAndamento') && !canEdit('Cancelada'));
  // Concluída é editável, com motivo.
  assert.ok(canEdit('Concluída'));
});

test('o saldo vem do backend; sem os agregados, nada de zero', () => {
  assert.deepEqual(financialSummary({ totalPrice: 2240, totalPaid: 1000, balanceDue: 1240 }), { total: 2240, consumptions: 0, paid: 1000, balance: 1240 });
  assert.deepEqual(financialSummary({ totalPrice: 500, consumptionsTotal: 14, totalPaid: 500, balanceDue: 14 }), { total: 500, consumptions: 14, paid: 500, balance: 14 });
  assert.equal(financialSummary({ totalPrice: 2240 }), null);
  assert.equal(financialSummary(null), null);
});

test('concluir com saldo pede aviso só quando o saldo é conhecido e positivo', () => {
  assert.equal(needsBalanceWarning('EmAndamento', 1240), true);
  assert.equal(needsBalanceWarning('EmAndamento', 0), false);
  assert.equal(needsBalanceWarning('EmAndamento', null), false);
  assert.equal(needsBalanceWarning('Confirmada', 1240), false);
});

test('etapa sugerida acompanha o andamento', () => {
  assert.equal(defaultPaymentStage('Pendente'), 'Confirmacao');
  assert.equal(defaultPaymentStage('Confirmada'), 'CheckIn');
  assert.equal(defaultPaymentStage('EmAndamento'), 'CheckOut');
});

test('estorno desconta os estornos anteriores do mesmo pagamento', () => {
  const payments = [
    { id: 'p1', amount: 1000, entryType: 'payment' },
    { id: 'r1', amount: -300.1, entryType: 'reversal', reversedPaymentId: 'p1' },
    { id: 'r2', amount: -50, entryType: 'reversal', reversedPaymentId: 'outro' },
  ];
  assert.equal(reversibleAmount(payments[0], payments), 699.9);
  assert.equal(reversibleAmount(payments[1], payments), 0);
  assert.equal(validateReversal('700', 'erro de digitação', 699.9), 'O estorno não pode passar do valor ainda estornável do pagamento.');
  assert.equal(validateReversal('100', 'ok', 699.9), 'Informe o motivo do estorno.');
  assert.equal(validateReversal('0', 'motivo', 699.9), 'Informe um valor válido para o estorno.');
  assert.equal(validateReversal('699,90', 'lançado em dobro', 699.9), null);
});

test('valor em reais aceita vírgula e ponto de milhar', () => {
  assert.equal(parseMoneyInput('1.240,50'), 1240.5);
  assert.equal(parseMoneyInput('1240.5'), 1240.5);
  assert.equal(parseMoneyInput('R$ 80'), 80);
  assert.ok(Number.isNaN(parseMoneyInput('abc')));
  assert.ok(Number.isNaN(parseMoneyInput('10,123')));
  assert.equal(validatePaymentAmount(''), 'Informe um valor válido para o pagamento');
  assert.equal(validatePaymentAmount('-5'), 'Informe um valor válido para o pagamento');
  assert.equal(validatePaymentAmount('1.240,00'), null);
});

test('edição mantém as mensagens de antes, na mesma ordem', () => {
  const base = {
    checkIn: new Date(2026, 9, 25), checkOut: new Date(2026, 9, 30), guests: [{ name: 'Pedro', age: 38 }],
    dailyRateOverride: '', discountAmount: '', priceOverrideReason: '', hadPricing: true,
  };
  assert.equal(validateReservationEdit({ ...base, checkIn: null }).error, 'Preencha as datas de check-in e check-out');
  assert.equal(validateReservationEdit({ ...base, checkOut: base.checkIn }).error, 'A data de check-out deve ser posterior à data de check-in');
  assert.deepEqual(validateReservationEdit({ ...base, guests: [{ name: '', age: 3 }] }), { dailyRate: undefined, discount: 0 });
  assert.equal(validateReservationEdit({ ...base, guests: [{ name: 'A', age: 3 }] }).error, 'Informe os nomes com pelo menos dois caracteres ou deixe para o check-in.');
  assert.equal(validateReservationEdit({ ...base, guests: [{ name: '', age: -1 }] }).error, 'Informe uma idade válida para cada acompanhante.');
  assert.equal(validateReservationEdit({ ...base, guests: [{ name: '', age: 18 }], requireGuestNames: true }).error, 'Complete os nomes dos acompanhantes antes do check-in.');
  assert.equal(validateReservationEdit({ ...base, dailyRateOverride: '0' }).error, 'Informe uma diária válida.');
  assert.equal(validateReservationEdit({ ...base, discountAmount: '-1' }).error, 'Informe um desconto válido.');
  assert.equal(validateReservationEdit({ ...base, dailyRateOverride: '448' }).error, 'Informe o motivo do ajuste manual de preço.');
  assert.deepEqual(validateReservationEdit({ ...base, dailyRateOverride: '448', priceOverrideReason: 'baixa temporada' }), { dailyRate: 448, discount: 0 });
  assert.deepEqual(validateReservationEdit({ ...base, hadPricing: false }), { dailyRate: undefined, discount: undefined });
});

test('a última alteração vira texto em português, sem inventar quem fez', () => {
  assert.deepEqual(auditEntry({ action: 'payment_reversed', actorType: 'user', occurredAt: '2026-10-27 09:02' }),
    { text: 'Pagamento estornado', actor: 'Equipe, pelo portal', occurredAt: '2026-10-27 09:02', reason: null });
  assert.equal(auditEntry({ action: 'updated', actorType: 'user', occurredAt: null, reason: ' Hóspede no 104 ' }).reason, 'Hóspede no 104');
  assert.equal(auditEntry({ action: 'created', actorType: null, occurredAt: null }).actor, null);
  assert.equal(auditEntry(undefined), null);
});

test('concluir sempre pergunta, com quarto e check-out; saída antecipada pelo dia do hotel', async () => {
  const { conclusionPrompt } = await import('../src/components/reserva/reserva-data.ts');
  const base = { guestName: 'Marcos', roomNumber: '104', checkOutDate: '2026-12-23T15:00:00.000Z', balance: 0 };
  // 20/12 às 07:55 no hotel: três dias antes do check-out.
  const early = conclusionPrompt({ ...base, now: new Date('2026-12-20T10:55:00Z') });
  assert.equal(early.title, 'Concluir a hospedagem de Marcos, quarto 104?');
  assert.match(early.description, /Check-out marcado para 23\/12/);
  assert.equal(early.earlyCheckout, 'Saída antecipada: o check-out estava marcado para 23/12.');
  assert.equal(early.balance, null);
  // 23/12 às 01:30 em Brasília ainda é 23/12 no hotel, mesmo sendo 04:30 UTC.
  assert.equal(conclusionPrompt({ ...base, now: new Date('2026-12-23T04:30:00Z') }).earlyCheckout, null);
  // 22/12 às 23:30 no hotel já é 23/12 em UTC, mas ainda é antes do check-out.
  assert.notEqual(conclusionPrompt({ ...base, now: new Date('2026-12-23T02:30:00Z') }).earlyCheckout, null);
  assert.equal(conclusionPrompt({ ...base, now: new Date('2026-12-24T12:00:00Z') }).earlyCheckout, null);
  const owing = conclusionPrompt({ ...base, roomNumber: null, balance: 240, now: new Date('2026-12-23T12:00:00Z') });
  assert.equal(owing.title, 'Concluir a hospedagem de Marcos?');
  assert.match(owing.balance, /Ainda faltam R\$\s240,00/);
  assert.equal(conclusionPrompt({ ...base, balance: null, now: new Date('2026-12-23T12:00:00Z') }).balance, null);
});

test('alterar uma concluída exige o motivo de 3 a 500 caracteres', async () => {
  const { isConcluded, validEditReason } = await import('../src/components/reserva/reserva-data.ts');
  assert.ok(isConcluded('Concluída') && isConcluded('Concluida') && !isConcluded('EmAndamento'));
  assert.equal(validEditReason('  ok '), false);
  assert.equal(validEditReason('Hóspede no 104'), true);
  assert.equal(validEditReason('x'.repeat(501)), false);
});
