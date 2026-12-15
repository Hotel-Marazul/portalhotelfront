import assert from "node:assert/strict";
import test from "node:test";
import { HttpError } from "../../utils/http-error.js";
import { planSplitSides, splitStatuses } from "./split.js";

const guests = [{ id: "bruno" }, { id: "carla" }, { id: "diego" }];
const holder = "ana-client";
const room = { kind: "room" as const, roomId: "104" };

test("casal muda de quarto: Carla vira titular do outro quarto e Diego é acompanhante", () => {
  const { stay, move } = planSplitSides(guests, {
    holderMoves: false, movingGuestIds: ["carla", "diego"], destination: room,
    newHolder: { clientId: "carla-client", guestId: "carla" }
  }, holder);
  assert.equal(stay.newHolder, null);
  assert.deepEqual(stay.companions.map((g) => g.id), ["bruno"]);
  assert.equal(move?.newHolder?.clientId, "carla-client");
  assert.deepEqual(move?.companions.map((g) => g.id), ["diego"]);
});

test("titular muda: quem fica escolhe um titular entre os que ficam", () => {
  const { stay, move } = planSplitSides(guests, {
    holderMoves: true, movingGuestIds: ["bruno"], destination: room,
    newHolder: { clientId: "carla-client", guestId: "carla" }
  }, holder);
  assert.equal(stay.newHolder?.guest.id, "carla");
  assert.deepEqual(stay.companions.map((g) => g.id), ["diego"]);
  assert.equal(move?.newHolder, null);
  assert.deepEqual(move?.companions.map((g) => g.id), ["bruno"]);
});

test("sai do hotel sem o titular: só a parte de quem fica, sem novo titular", () => {
  const { stay, move } = planSplitSides(guests, { holderMoves: false, movingGuestIds: ["carla", "diego"], destination: { kind: "leave" } }, holder);
  assert.equal(move, null);
  assert.deepEqual(stay.companions.map((g) => g.id), ["bruno"]);
});

test("recusa divisões sem sentido", () => {
  const code = (fn: () => unknown) => assert.throws(fn, (error) => error instanceof HttpError && error.statusCode === 400);
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: [], destination: room }, holder));
  code(() => planSplitSides(guests, { holderMoves: true, movingGuestIds: ["bruno", "carla", "diego"], destination: room }, holder));
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: ["x"], destination: room }, holder));
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: ["carla"], destination: room }, holder));
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: ["carla"], destination: room,
    newHolder: { clientId: "x", guestId: "bruno" } }, holder));
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: ["carla"], destination: room,
    newHolder: { clientId: holder, guestId: "carla" } }, holder));
  code(() => planSplitSides(guests, { holderMoves: false, movingGuestIds: ["carla"], destination: { kind: "leave" },
    newHolder: { clientId: "x", guestId: "carla" } }, holder));
});

test("status das partes", () => {
  assert.deepEqual(splitStatuses("Confirmada", "2026-12-27", "2026-12-15"), { original: "Confirmada", parts: "Confirmada" });
  assert.deepEqual(splitStatuses("Pendente", "2026-12-27", "2026-12-15"), { original: "Pendente", parts: "Pendente" });
  assert.deepEqual(splitStatuses("EmAndamento", "2026-12-27", "2026-12-27"), { original: "Concluída", parts: "EmAndamento" });
  assert.deepEqual(splitStatuses("EmAndamento", "2026-12-28", "2026-12-27"), { original: "EmAndamento", parts: "Confirmada" });
  assert.throws(() => splitStatuses("Cancelada", "2026-12-27", "2026-12-15"));
  assert.throws(() => splitStatuses("Concluída", "2026-12-27", "2026-12-15"));
});
