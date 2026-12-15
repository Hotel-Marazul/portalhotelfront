import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTodoItems, indicatorState, movementCounts, nextAction, reservationPeople } from '../src/components/today/today-data.ts';

const reservation = (status, guests = 0, id = status) => ({ id, status, guests: Array.from({ length: guests }, () => ({})) });

test('"A fazer" uses only the existing sources and keeps at most four items', () => {
  const items = buildTodoItems({ overdue: 3, urgentConversations: 2, maintenanceRooms: 1 });
  assert.deepEqual(items.map(i => i.title), [
    '2 conversas no WhatsApp para responder agora',
    '3 reservas passaram da saída sem fechar',
    '1 quarto em manutenção',
  ]);
  assert.deepEqual(items.map(i => i.href), ['/whatsapp', '/reservas?vista=lista', '/quarto']);
  assert.ok(items.length <= 4);
});

test('"A fazer" leaves out sources that are zero or did not load', () => {
  assert.deepEqual(buildTodoItems({ overdue: 0, urgentConversations: null, maintenanceRooms: 2 }).map(i => i.title), ['2 quartos em manutenção']);
  assert.deepEqual(buildTodoItems({ overdue: null, urgentConversations: null, maintenanceRooms: null }), []);
});

test('an indicator whose route failed shows the error, never zero', () => {
  assert.deepEqual(indicatorState({ loading: false, error: 'Erro 500', data: null }), { kind: 'error' });
  assert.deepEqual(indicatorState({ loading: true, error: null, data: null }), { kind: 'loading' });
  assert.deepEqual(indicatorState({ loading: false, error: null, data: { waiting: 0 } }), { kind: 'ready', data: { waiting: 0 } });
});

test('movement counts: arrivals checked in, departures done, guests staying with people', () => {
  const counts = movementCounts({
    arrivals: [reservation('Confirmada'), reservation('EmAndamento', 1, 'a2'), reservation('Concluída', 0, 'a3')],
    departures: [reservation('EmAndamento'), reservation('Concluída', 0, 'd2'), reservation('Concluida', 0, 'd3')],
    staying: [reservation('EmAndamento', 1), reservation('EmAndamento', 3, 's2')],
  });
  assert.deepEqual(counts, { arrivals: 3, arrived: 2, departures: 3, departed: 2, staying: 2, people: 6 });
});

test('the first guest is the client, so people = 1 + extra guests', () => {
  assert.equal(reservationPeople(reservation('Confirmada')), 1);
  assert.equal(reservationPeople(reservation('Confirmada', 2)), 3);
});

test('each row offers the next step of the lifecycle', () => {
  assert.equal(nextAction('arrivals', 'Confirmada'), 'checkin');
  assert.equal(nextAction('arrivals', 'Pendente'), 'open');
  assert.equal(nextAction('departures', 'EmAndamento'), 'checkout');
  assert.equal(nextAction('departures', 'Concluída'), 'open');
  assert.equal(nextAction('staying', 'EmAndamento'), 'open');
});

test('"A fazer" lists today\'s arrivals whose room is not ready, ignoring unknown cleaning and guests already in', async () => {
  const { arrivalsInUnreadyRooms } = await import('../src/components/today/today-data.ts');
  const arrivals = [
    { status: 'Confirmada', room: { id: 'r1' } },
    { status: 'Pendente', roomId: 'r2' },
    { status: 'Confirmada', room: { id: 'r3' } },
    { status: 'EmAndamento', room: { id: 'r1' } },
    { status: 'Confirmada', room: { id: 'sem-dado' } },
  ];
  const cleaning = { r1: 'precisa_limpar', r2: 'em_limpeza', r3: 'limpo' };
  assert.equal(arrivalsInUnreadyRooms(arrivals, cleaning), 2);
  assert.deepEqual(buildTodoItems({ overdue: null, urgentConversations: 1, maintenanceRooms: null, unreadyArrivals: 2 }).map(i => i.title), [
    '1 conversa no WhatsApp para responder agora',
    '2 chegadas de hoje com o quarto ainda não pronto',
  ]);
});

test('split parts are not arrivals: out of the tab, the counts and the unready rooms', async () => {
  const { withoutSplitParts, arrivalsInUnreadyRooms } = await import('../src/components/today/today-data.ts');
  const arrivals = [
    { id: 'a1', status: 'Confirmada', room: { id: 'r1' }, splitFromReservationId: null },
    { id: 'p1', status: 'Confirmada', room: { id: 'r2' }, splitFromReservationId: 'o1' },
  ];
  assert.deepEqual(withoutSplitParts(arrivals).map(r => r.id), ['a1']);
  assert.equal(movementCounts({ arrivals: withoutSplitParts(arrivals), departures: [], staying: [] }).arrivals, 1);
  assert.equal(arrivalsInUnreadyRooms(arrivals, { r1: 'limpo', r2: 'precisa_limpar' }), 0);
});

test('a split original leaving today offers the handover until every part is in', async () => {
  const { departureAction } = await import('../src/components/today/today-data.ts');
  const original = { id: 'o1', status: 'EmAndamento', splitInto: ['p1', 'p2'] };
  const parts = [{ id: 'p1', status: 'Confirmada' }, { id: 'p2', status: 'EmAndamento' }];
  assert.equal(departureAction(original, parts), 'handover');
  // Sem as partes na lista, ainda é troca: a original só sai pela troca.
  assert.equal(departureAction(original), 'handover');
  assert.equal(departureAction(original, parts.map(p => ({ ...p, status: 'EmAndamento' }))), 'checkout');
  // Troca feita: a original concluída segue a regra normal.
  assert.equal(departureAction({ ...original, status: 'Concluída' }, parts), 'open');
  assert.equal(departureAction({ id: 'x', status: 'EmAndamento', splitInto: [] }), 'checkout');
});

test('a split original says where the stay continues', async () => {
  const { splitNote } = await import('../src/components/today/today-data.ts');
  const original = { id: 'o1', status: 'EmAndamento', splitInto: ['p1', 'p2'] };
  assert.equal(splitNote({ id: 'x', status: 'EmAndamento', splitInto: [] }), null);
  assert.equal(splitNote(original), 'troca de quarto');
  assert.equal(splitNote(original, [{ id: 'p1', status: 'Confirmada', room: { number: 104 } }, { id: 'zz', status: 'Confirmada', room: { number: 999 } }]), 'continua no 104');
  assert.equal(splitNote(original, [
    { id: 'p1', status: 'Confirmada', room: { number: 101, displayNumber: '101' } },
    { id: 'p2', status: 'Confirmada', room: { number: 104 } },
  ]), 'continua no 101 e 104');
});
