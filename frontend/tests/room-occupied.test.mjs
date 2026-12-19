import assert from "node:assert/strict";
import test from "node:test";
import { roomOccupiedMessage } from "../src/utils/api-error.ts";

const axiosError = (status, data) => ({ isAxiosError: true, response: { status, data } });

test("check-in em quarto ocupado vira aviso com a mensagem do backend", () => {
  const message = "O quarto ainda está ocupado por Bruno: o check-out dessa hospedagem não foi feito.";
  assert.equal(roomOccupiedMessage(axiosError(409, { message, details: { code: "ROOM_OCCUPIED" } })), message);
  assert.equal(roomOccupiedMessage(axiosError(409, { details: { code: "ROOM_OCCUPIED" } })), "O quarto ainda está ocupado.");
});

test("outros conflitos continuam como erro comum", () => {
  assert.equal(roomOccupiedMessage(axiosError(409, { message: "A reserva foi alterada por outra operação." })), null);
  assert.equal(roomOccupiedMessage(axiosError(400, { details: { code: "ROOM_OCCUPIED" } })), null);
  assert.equal(roomOccupiedMessage(new Error("x")), null);
});
