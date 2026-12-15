import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { formatHotelDate } from "../../src/utils/reservation.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { balances } from "../../src/modules/management/management.queries.js";

type Guest = { id: string; name: string; age: number };
type Detail = {
  id: string; roomId: string; clientId: string; status: string; version: number; totalPrice: number; balanceDue: number;
  checkInDate: string; checkOutDate: string; guests: Guest[]; bookingGroupId: string | null;
  splitFromReservationId: string | null; splitInto: string[];
  additionalGuests: Array<{ age: number | null; amount: number; basis: string; rule: { name: string } | null }>;
  group: { id: string; totalPrice: number; balanceDue: number; paidTotal: number;
    reservations: Array<{ id: string; roomLabel: string; roomType: string; checkInDate: string; checkOutDate: string; totalPrice: number;
      splitFromReservationId: string | null; people: number; nights: number | null; dailyRate: number | null; additionalDailyTotal: number; consumptionsTotal: number }> } | null;
};
type SplitBody = { bookingGroupId: string; original: Detail; parts: Detail[]; idempotent?: boolean; message?: string };
type Piece = { role: string; roomLabel: string; people: number; status: string; pricing: { totalPrice: number; nights: number } };

const civil = (value: string) => formatHotelDate(new Date(value));
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

test("dividir estadia: troca de quarto, saída, diária manual, pacote e hóspede na casa", async () => {
  assert.match(env.DB_NAME, /test/, "Execute somente em banco de testes.");
  await initializeDatabase();
  const userId = randomUUID();
  const categoryId = randomUUID();
  const [room101, room104, room105, room106] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const anaId = randomUUID();
  const carlaId = randomUUID();
  const adultRule = randomUUID();
  await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Recepção', $2, 'fixture', 'receptionist')`,
    [userId, `${userId}@example.test`]);
  await pool.query(`INSERT INTO clients (id, full_name, fone, email) VALUES ($1, 'Ana Souza', '(51) 99999-0000', ''), ($2, 'Carla Lima', '(51) 98888-0000', '')`,
    [anaId, carlaId]);
  await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 430, 258, 430)`,
    [categoryId, `Divisão ${categoryId}`]);
  await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id)
    VALUES ($1, 6101, 'Teste', 4, 430, 'Disponível', $5), ($2, 6104, 'Teste', 2, 430, 'Disponível', $5),
           ($3, 6105, 'Teste', 2, 430, 'Disponível', $5), ($4, 6106, 'Teste', 4, 430, 'Disponível', $5)`,
    [room101, room104, room105, room106, categoryId]);
  await pool.query(`INSERT INTO pricing_rules (id, name, description, min_age, max_age, price) VALUES ($1, $2, 'Adulto', 12, 120, 120)`,
    [adultRule, `Divisão adulto ${adultRule}`]);

  const server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}`
  };
  const call = async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };
  const reserve = async (roomId: string, checkInDate: string, checkOutDate: string, ages: number[], extra: Record<string, unknown> = {}) => {
    const created = await call("/reservations", "POST", {
      clientId: anaId, roomId, checkInDate, checkOutDate, idempotencyKey: randomUUID(),
      guests: ages.map((age, index) => ({ name: `Acompanhante ${index + 1}`, age, pricingRuleId: adultRule })), ...extra
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    return created.body as Detail;
  };
  const reservationCount = async () => Number((await pool.query(`SELECT COUNT(*) FROM reservations`)).rows[0].count);

  try {
    // 101 de 26 a 29/12 com 4 adultos: casal 430 + 2 adultos x 120 = 670 por noite.
    const stay = await reserve(room101, "2039-12-26", "2039-12-29", [40, 38, 39]);
    assert.equal(stay.totalPrice, 670 * 3);
    const [bruno, carla, diego] = stay.guests;
    const paid = await call(`/reservations/${stay.id}/payments`, "POST", { stage: "Confirmacao", method: "Pix", amount: 1000, idempotencyKey: randomUUID() });
    assert.equal(paid.status, 201, JSON.stringify(paid.body));
    const version = ((await call(`/reservations/${stay.id}`)).body as Detail).version;

    const request = {
      version, idempotencyKey: randomUUID(), splitDate: "2039-12-27",
      movingGuestIds: [carla.id, diego.id], destination: { kind: "room", roomId: room104 },
      newHolder: { clientId: carlaId, guestId: carla.id }
    };

    // Prévia: calcula as três partes e não grava nada.
    const before = await reservationCount();
    const preview = await call(`/reservations/${stay.id}/split/preview`, "POST", request);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    const previewBody = preview.body as { original: Piece; parts: Piece[] };
    assert.deepEqual([previewBody.original, ...previewBody.parts].map((piece) => [piece.roomLabel, piece.people, piece.pricing.totalPrice]),
      [["6101", 4, 670], ["6101", 2, 860], ["6104", 2, 860]]);
    assert.equal(await reservationCount(), before);
    assert.equal(((await call(`/reservations/${stay.id}`)).body as Detail).totalPrice, 2010);

    // Versão diferente da atual: 409.
    assert.equal((await call(`/reservations/${stay.id}/split`, "POST", { ...request, version: version + 5, idempotencyKey: randomUUID() })).status, 409);

    // Divisão: original 26→27 com 4 pessoas; 101 e 104 de 27 a 29 com um casal cada.
    const split = await call(`/reservations/${stay.id}/split`, "POST", request);
    assert.equal(split.status, 201, JSON.stringify(split.body));
    const result = split.body as SplitBody;
    assert.equal(result.original.id, stay.id);
    assert.equal(civil(result.original.checkOutDate), "2039-12-27");
    assert.equal(result.original.totalPrice, 670);
    assert.equal(result.original.guests.length, 3);
    assert.deepEqual(result.original.splitInto, result.parts.map((part) => part.id));
    const [stayPart, movePart] = result.parts;
    assert.deepEqual([stayPart.roomId, stayPart.clientId, stayPart.totalPrice, stayPart.guests.map((g) => g.name)],
      [room101, anaId, 860, [bruno.name]]);
    assert.deepEqual([movePart.roomId, movePart.clientId, movePart.totalPrice, movePart.guests.map((g) => g.name)],
      [room104, carlaId, 860, [diego.name]]);
    for (const part of result.parts) {
      assert.equal(civil(part.checkInDate), "2039-12-27");
      assert.equal(civil(part.checkOutDate), "2039-12-29");
      assert.equal(part.splitFromReservationId, stay.id);
      assert.equal(part.bookingGroupId, result.bookingGroupId);
      assert.equal(part.status, "Pendente");
    }
    assert.notEqual(movePart.guests[0].id, diego.id, "o acompanhante copiado ganha id novo");
    const group = ((await call(`/reservations/${movePart.id}`)).body as Detail).group;
    assert.equal(group?.reservations.length, 3);
    assert.equal(group?.totalPrice, 2390);
    assert.equal(group?.balanceDue, 1390);
    assert.ok(group?.reservations.every((item) => item.checkInDate && item.checkOutDate));
    // Resumo: cada parte com pessoas, diárias e de onde saiu; o pago do grupo à parte.
    assert.deepEqual(group?.reservations.map((item) => [item.roomLabel, item.roomType, item.people, item.nights, item.dailyRate, item.additionalDailyTotal, item.splitFromReservationId]),
      [["6101", "Teste", 4, 1, 430, 240, null], ["6101", "Teste", 2, 2, 430, 0, stay.id], ["6104", "Teste", 2, 2, 430, 0, stay.id]]);
    assert.equal(group?.paidTotal, 1000);
    assert.ok(group?.reservations.every((item) => item.consumptionsTotal === 0));
    // Adicionais por hóspede na original: o primeiro adulto completa o casal, os outros dois pagam 120.
    const originalDetail = (await call(`/reservations/${stay.id}`)).body as Detail;
    assert.deepEqual(originalDetail.additionalGuests.map((guest) => [guest.age, guest.amount, guest.basis, guest.rule?.name]),
      [[38, 120, "per_daily", `Divisão adulto ${adultRule}`], [39, 120, "per_daily", `Divisão adulto ${adultRule}`]]);
    assert.deepEqual(((await call(`/reservations/${stayPart.id}`)).body as Detail).additionalGuests, []);
    // Regra com preço novo depois da reserva: a conta não bate e o Resumo fica só com a soma.
    await pool.query(`UPDATE pricing_rules SET price = 150 WHERE id = $1`, [adultRule]);
    assert.deepEqual(((await call(`/reservations/${stay.id}`)).body as Detail).additionalGuests, []);
    await pool.query(`UPDATE pricing_rules SET price = 120 WHERE id = $1`, [adultRule]);
    // Acompanhante pago sem regra (reserva antiga): o detalhe abre, sem a lista.
    await pool.query(`UPDATE reservation_guests SET pricing_rule_id = NULL WHERE id = $1`, [diego.id]);
    const noRule = await call(`/reservations/${stay.id}`);
    assert.equal(noRule.status, 200, JSON.stringify(noRule.body));
    assert.deepEqual((noRule.body as Detail).additionalGuests, []);
    await pool.query(`UPDATE reservation_guests SET pricing_rule_id = $2 WHERE id = $1`, [diego.id, adultRule]);
    // Gestão (a receber): o sinal de 1000 na original abate as partes; a original não aparece devendo.
    const owed = await balances([stay.id, ...result.parts.map((part) => part.id)]);
    assert.equal(owed.reduce((sum, row) => sum + row.balance, 0), 1390);
    assert.ok(!owed.some((row) => row.id === stay.id));

    // Repetido: mesmas reservas; com outro conteúdo, 409.
    const replay = await call(`/reservations/${stay.id}/split`, "POST", request);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.deepEqual((replay.body as SplitBody).parts.map((part) => part.id), result.parts.map((part) => part.id));
    assert.equal((await call(`/reservations/${stay.id}/split`, "POST", { ...request, splitDate: "2039-12-28" })).status, 409);

    // Quarto de destino ocupado: nada é gravado.
    await reserve(room105, "2040-01-11", "2040-01-13", []);
    const busy = await reserve(room101, "2040-01-10", "2040-01-14", [30]);
    const count = await reservationCount();
    const blocked = await call(`/reservations/${busy.id}/split`, "POST", {
      version: busy.version, idempotencyKey: randomUUID(), splitDate: "2040-01-11",
      movingGuestIds: [busy.guests[0].id], destination: { kind: "room", roomId: room105 },
      newHolder: { clientId: carlaId, guestId: busy.guests[0].id }
    });
    assert.equal(blocked.status, 409);
    assert.match((blocked.body as SplitBody).message ?? "", /6105/);
    assert.equal(await reservationCount(), count);
    assert.equal(((await call(`/reservations/${busy.id}`)).body as Detail).version, busy.version);

    // Data fora da estadia: 400.
    assert.equal((await call(`/reservations/${busy.id}/split`, "POST", {
      version: busy.version, idempotencyKey: randomUUID(), splitDate: "2040-01-10",
      movingGuestIds: [busy.guests[0].id], destination: { kind: "leave" }
    })).status, 400);

    // Sai do hotel: só a parte de quem fica (titular sozinho, tarifa de solteiro).
    const left = await call(`/reservations/${busy.id}/split`, "POST", {
      version: busy.version, idempotencyKey: randomUUID(), splitDate: "2040-01-12",
      movingGuestIds: [busy.guests[0].id], destination: { kind: "leave" }
    });
    assert.equal(left.status, 201, JSON.stringify(left.body));
    const leftBody = left.body as SplitBody;
    assert.equal(leftBody.parts.length, 1);
    assert.equal(leftBody.original.totalPrice, 430 * 2);
    assert.deepEqual([leftBody.parts[0].roomId, leftBody.parts[0].guests.length, leftBody.parts[0].totalPrice], [room101, 0, 258 * 2]);

    // Diária manual: as partes herdam o valor; a recepção troca o de quem muda.
    const manual = await reserve(room106, "2040-02-01", "2040-02-04", [40, 38, 39],
      { dailyRateOverride: 900, priceOverrideReason: "Valor combinado" });
    const manualSplit = await call(`/reservations/${manual.id}/split`, "POST", {
      version: manual.version, idempotencyKey: randomUUID(), splitDate: "2040-02-02",
      movingGuestIds: [manual.guests[1].id, manual.guests[2].id], destination: { kind: "room", roomId: room104 },
      newHolder: { clientId: carlaId, guestId: manual.guests[1].id },
      prices: { move: { dailyRateOverride: 500, priceOverrideReason: "Quarto do casal 2" } }
    });
    assert.equal(manualSplit.status, 201, JSON.stringify(manualSplit.body));
    const manualBody = manualSplit.body as SplitBody;
    assert.deepEqual([manualBody.original.totalPrice, ...manualBody.parts.map((part) => part.totalPrice)], [900, 1800, 1000]);

    // Tarifa diária com mínimo de 3 noites: as partes menores herdam a tarifa.
    const planId = randomUUID();
    await pool.query(`INSERT INTO rate_plans (id, name, billing_mode, minimum_nights) VALUES ($1, 'Feriado teste', 'daily', 3)`, [planId]);
    await pool.query(`INSERT INTO rate_plan_prices (plan_id, category_id, meal_plan, occupancy, amount)
      VALUES ($1, $2, 'breakfast', 'couple', 473), ($1, $2, 'breakfast', 'single', 300)`, [planId, categoryId]);
    const holiday = await reserve(room106, "2040-03-01", "2040-03-04", [40, 38, 39], { ratePlanId: planId, ratePlanVersion: 1 });
    assert.equal(holiday.totalPrice, (473 + 240) * 3);
    const holidaySplit = await call(`/reservations/${holiday.id}/split`, "POST", {
      version: holiday.version, idempotencyKey: randomUUID(), splitDate: "2040-03-02",
      movingGuestIds: [holiday.guests[1].id, holiday.guests[2].id], destination: { kind: "room", roomId: room104 },
      newHolder: { clientId: carlaId, guestId: holiday.guests[1].id }
    });
    assert.equal(holidaySplit.status, 201, JSON.stringify(holidaySplit.body));
    assert.deepEqual([(holidaySplit.body as SplitBody).original.totalPrice, ...(holidaySplit.body as SplitBody).parts.map((p) => p.totalPrice)],
      [713, 946, 946]);

    // Pacote: recusado.
    const packageId = randomUUID();
    await pool.query(`INSERT INTO rate_plans (id, name, billing_mode, valid_from, valid_until, minimum_nights)
      VALUES ($1, 'Pacote teste', 'package', '2040-04-01', '2040-04-04', 3)`, [packageId]);
    await pool.query(`INSERT INTO rate_plan_prices (plan_id, category_id, meal_plan, occupancy, amount)
      VALUES ($1, $2, 'breakfast', 'couple', 2000)`, [packageId, categoryId]);
    const pack = await reserve(room106, "2040-04-01", "2040-04-04", [40], { ratePlanId: packageId, ratePlanVersion: 1 });
    const packSplit = await call(`/reservations/${pack.id}/split`, "POST", {
      version: pack.version, idempotencyKey: randomUUID(), splitDate: "2040-04-02",
      movingGuestIds: [pack.guests[0].id], destination: { kind: "leave" }
    });
    assert.equal(packSplit.status, 409);
    assert.match((packSplit.body as SplitBody).message ?? "", /pacote/i);

    // Hospedada, divisão hoje: a original termina e as partes já entram.
    const today = formatHotelDate(new Date());
    const inHouse = await reserve(room105, addDays(today, -1), addDays(today, 2), [40]);
    await pool.query(`UPDATE reservations SET status = 'EmAndamento' WHERE id = $1`, [inHouse.id]);
    const nowSplit = await call(`/reservations/${inHouse.id}/split`, "POST", {
      version: inHouse.version, idempotencyKey: randomUUID(), splitDate: today,
      movingGuestIds: [inHouse.guests[0].id], destination: { kind: "leave" }
    });
    assert.equal(nowSplit.status, 201, JSON.stringify(nowSplit.body));
    assert.equal((nowSplit.body as SplitBody).original.status, "Concluída");
    assert.equal((nowSplit.body as SplitBody).parts[0].status, "EmAndamento");

    // Hospedada, divisão amanhã: a original segue hospedada e as partes esperam a troca.
    const later = await reserve(room101, addDays(today, -1), addDays(today, 3), [40, 38, 39]);
    await pool.query(`UPDATE reservations SET status = 'EmAndamento' WHERE id = $1`, [later.id]);
    const laterSplit = await call(`/reservations/${later.id}/split`, "POST", {
      version: later.version, idempotencyKey: randomUUID(), splitDate: addDays(today, 1),
      movingGuestIds: [later.guests[1].id, later.guests[2].id], destination: { kind: "room", roomId: room106 },
      newHolder: { clientId: carlaId, guestId: later.guests[1].id }
    });
    assert.equal(laterSplit.status, 201, JSON.stringify(laterSplit.body));
    assert.equal((laterSplit.body as SplitBody).original.status, "EmAndamento");
    assert.deepEqual((laterSplit.body as SplitBody).parts.map((part) => part.status), ["Confirmada", "Confirmada"]);

    // Troca antes da data: recusada.
    const laterOriginal = (laterSplit.body as SplitBody).original;
    assert.equal((await call(`/reservations/${laterOriginal.id}/split/handover`, "POST", { version: laterOriginal.version })).status, 409);

    // Chega o dia (simulado trazendo a data da divisão para hoje): a troca conclui a original e hospeda as partes.
    const partIds = (laterSplit.body as SplitBody).parts.map((part) => part.id);
    await pool.query(`UPDATE reservations SET check_out_date = check_out_date - INTERVAL '1 day' WHERE id = $1`, [laterOriginal.id]);
    await pool.query(`UPDATE reservations SET check_in_date = check_in_date - INTERVAL '1 day' WHERE id = ANY($1::uuid[])`, [partIds]);

    // Painel do dia: nem as partes que entram hoje nem as originais que saem hoje contam.
    const counter = await call("/reservations/counter-summary");
    assert.equal(counter.status, 200, JSON.stringify(counter.body));
    const counts = counter.body as { checkInsHoje: number; checkOutsHoje: number };
    assert.deepEqual([counts.checkInsHoje, counts.checkOutsHoje], [0, 0]);

    assert.equal((await call(`/reservations/${laterOriginal.id}/split/handover`, "POST", { version: laterOriginal.version + 5 })).status, 409);
    const handover = await call(`/reservations/${laterOriginal.id}/split/handover`, "POST", { version: laterOriginal.version });
    assert.equal(handover.status, 200, JSON.stringify(handover.body));
    const handed = handover.body as { original: Detail; parts: Detail[] };
    assert.equal(handed.original.status, "Concluída");
    assert.deepEqual(handed.parts.map((part) => part.status), ["EmAndamento", "EmAndamento"]);
    // Feita a troca, não há mais nada a trocar.
    assert.equal((await call(`/reservations/${laterOriginal.id}/split/handover`, "POST", { version: handed.original.version })).status, 409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
