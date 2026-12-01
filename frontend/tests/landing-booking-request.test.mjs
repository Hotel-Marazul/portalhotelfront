import assert from "node:assert/strict";
import test from "node:test";
import * as booking from "../src/components/landing/booking-request.ts";

const TODAY = "2026-12-01";
const stay = (over = {}) => ({ checkIn: "2027-01-10", checkOut: "2027-01-15", adults: 2, childAges: [], ...over });
const textOf = url => {
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://wa.me");
  assert.equal(parsed.pathname, "/5551982180262");
  return parsed.searchParams.get("text");
};

test("família com uma criança: datas com ano, noites, adultos e idade", () => {
  const request = stay({ childAges: [4] });
  assert.ok(booking.isStayValid(request, TODAY));
  const text = textOf(booking.getStayRequestUrl(request));
  for (const part of ["10/01/2027", "15/01/2027", "5 noites", "2 adultos", "1 criança (4 anos)"]) assert.ok(text.includes(part), part);
  assert.ok(!text.includes("mais de um quarto"));
});

test("criança sem idade não envia e aponta qual falta", () => {
  const errors = booking.validateStay(stay({ childAges: [6, null] }), TODAY);
  assert.deepEqual(errors.missingAges, [1]);
  assert.equal(booking.isStayValid(stay({ childAges: [6, null] }), TODAY), false);
});

test("saída igual ou antes da entrada não envia", () => {
  assert.match(booking.validateStay(stay({ checkOut: "2027-01-10" }), TODAY).dates, /depois da entrada/);
  assert.match(booking.validateStay(stay({ checkOut: "2027-01-09" }), TODAY).dates, /depois da entrada/);
});

test("datas fora da temporada são aceitas; passadas e vazias não", () => {
  assert.ok(booking.isStayValid(stay({ checkIn: "2027-07-10", checkOut: "2027-07-12" }), TODAY));
  assert.match(booking.validateStay(stay({ checkIn: "2026-11-30" }), TODAY).dates, /já passou/);
  assert.match(booking.validateStay(stay({ checkIn: null }), TODAY).dates, /Escolha/);
  assert.ok(booking.isStayValid(stay({ checkIn: TODAY, checkOut: "2026-12-02" }), TODAY));
});

test("acima de 4 pessoas a mensagem avisa, sem bloquear", () => {
  const request = stay({ adults: 4, childAges: [3, 9] });
  assert.ok(booking.isStayValid(request, TODAY));
  assert.match(textOf(booking.getStayRequestUrl(request)), /Somos 6 pessoas; talvez seja preciso mais de um quarto/);
  assert.doesNotMatch(textOf(booking.getStayRequestUrl(stay({ adults: 2, childAges: [3, 9] }))), /mais de um quarto/);
});

test("plurais de adulto, criança, noite e idade", () => {
  assert.equal(booking.describeGuests(stay({ adults: 1 })), "1 adulto");
  assert.equal(booking.describeGuests(stay({ childAges: [4, 8] })), "2 adultos e 2 crianças (4 e 8 anos)");
  assert.equal(booking.describeGuests(stay({ childAges: [1] })), "2 adultos e 1 criança (1 ano)");
  assert.equal(booking.describeGuests(stay({ childAges: [0, 5] })), "2 adultos e 2 crianças (menos de 1 ano e 5 anos)");
  assert.match(textOf(booking.getStayRequestUrl(stay({ checkOut: "2027-01-11" }))), /\(1 noite\)/);
});

test("noites atravessam virada de mês e de ano", () => {
  assert.equal(booking.nightsBetween("2026-12-30", "2027-01-02"), 3);
  assert.equal(booking.nightsBetween("2027-02-27", "2027-03-01"), 2);
});

test("acomodação leva o pedido quando ele é válido", () => {
  const text = textOf(booking.getRoomReservationUrl("Luxo", stay({ childAges: [4] }), TODAY));
  for (const part of ["Luxo", "10/01/2027", "15/01/2027", "1 criança (4 anos)"]) assert.ok(text.includes(part), part);
});

test("acomodação sem pedido mantém a mensagem de antes", () => {
  const before = "Olá! Tenho interesse na acomodação Luxo do Hotel Marazul. Podemos conversar sobre datas e valores?";
  assert.equal(textOf(booking.getRoomReservationUrl("Luxo")), before);
  assert.equal(textOf(booking.getRoomReservationUrl("Luxo", booking.EMPTY_STAY, TODAY)), before);
  assert.equal(textOf(booking.getRoomReservationUrl("Luxo", stay({ childAges: [null] }), TODAY)), before);
});

test("criança vai até 11 anos; 12 ou mais conta como adulto", () => {
  assert.equal(booking.MAX_CHILD_AGE, 11);
});
