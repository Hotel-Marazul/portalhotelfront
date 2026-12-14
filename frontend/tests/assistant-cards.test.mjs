import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstFreeStretch, newReservationHref, reservationHref, shortDate } from '../src/components/assistant/assistant-context.ts';
import { newReservationFromQuery } from '../src/components/nova-reserva/nova-reserva-data.ts';

const ROOM = '10000000-0000-4000-8000-000000000001';

test('the "Nova reserva" shortcut carries room and dates, and refuses anything odd', () => {
  assert.equal(newReservationHref(ROOM, '2027-01-05', '2027-01-06'), `/reservas?nova=1&quarto=${ROOM}&entrada=2027-01-05&saida=2027-01-06`);
  assert.equal(newReservationHref('javascript:alert(1)', '2027-01-05', '2027-01-06'), null);
  assert.equal(newReservationHref(ROOM, '2027-01-06', '2027-01-05'), null);
  assert.equal(newReservationHref(ROOM, '', ''), null);
  assert.equal(reservationHref(ROOM), `/reservas?reserva=${ROOM}`);
  assert.equal(reservationHref('../x'), null);
});

test('the reservations page reads the shortcut back into the modal values', () => {
  const values = newReservationFromQuery(new URLSearchParams({ nova: '1', quarto: ROOM, entrada: '2027-01-05', saida: '2027-01-07' }));
  assert.equal(values.roomId, ROOM);
  assert.equal(values.checkInDate.getDate(), 5);
  assert.equal(values.checkOutDate.getDate(), 7);
  assert.deepEqual(newReservationFromQuery(new URLSearchParams({ nova: '1' })), {});
  // Datas trocadas ou inválidas: nada de quarto nem datas.
  assert.deepEqual(newReservationFromQuery(new URLSearchParams({ quarto: ROOM, entrada: '2027-01-07', saida: '2027-01-05' })), {});
  assert.deepEqual(newReservationFromQuery(new URLSearchParams({ quarto: ROOM, entrada: '2027-02-30', saida: '2027-03-01' })), {});
  assert.equal(newReservationFromQuery(new URLSearchParams({ quarto: 'x', entrada: '2027-01-05', saida: '2027-01-06' })).roomId, undefined);
});

test('partial availability turns the first run of free nights into a stay', () => {
  assert.deepEqual(firstFreeStretch(['2027-01-05', '2027-01-06', '2027-01-08']), { checkIn: '2027-01-05', checkOut: '2027-01-07' });
  assert.deepEqual(firstFreeStretch(['2026-12-31']), { checkIn: '2026-12-31', checkOut: '2027-01-01' });
  assert.equal(firstFreeStretch([]), null);
  assert.equal(shortDate('2027-01-05'), '05/01');
  assert.equal(shortDate('2027-01-05', true), '05/01/2027');
});
