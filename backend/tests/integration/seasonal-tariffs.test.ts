import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { buildConversationFacts } from "../../src/modules/whatsapp/facts.service.js";

test("tarifas sazonais: cotação, gravação, replay, snapshot e WhatsApp no PostgreSQL", async () => {
  assert.ok(process.env.DB_NAME?.endsWith("_test"), "Executar somente em banco descartável terminado em _test.");
  await initializeDatabase();
  const code = `test-${randomUUID()}`;
  const user = (await pool.query("SELECT id,email,role FROM users WHERE role='admin' LIMIT 1")).rows[0];
  assert.ok(user);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken(user)}` };
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api`;
  async function request(path: string, body?: unknown, method = "POST") {
    const response = await fetch(`${url}${path}`, { headers, method, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json();
    return { status: response.status, body: result };
  }
  const clientId = randomUUID();
  try {
    await pool.query("INSERT INTO clients (id,full_name,cpf,email,fone) VALUES ($1,'Fixture Tarifas','00000000000',$2,'00000000000')", [clientId, `${clientId}@example.invalid`]);
    for (const [min, max, amount, basis] of [[0, 2, 0, "per_daily"], [3, 5, 100, "per_stay"], [6, 11, 120, "per_daily"], [12, 120, 200, "per_daily"]] as const) {
      await pool.query("INSERT INTO pricing_rules (id,name,description,min_age,max_age,price,billing_basis,catalog_code) VALUES ($1,$2,'Fixture',$3,$4,$5,$6,$7)", [randomUUID(), `${code}-${min}`, min, max, amount, basis, code]);
    }
    const categories: Array<{ id: string; roomId: string; breakfast: number; halfBoard: number; name: string }> = [];
    let number = 8000000;
    for (const [name, breakfast, halfBoard] of [["Super Luxo", 528, 638], ["Luxo", 495, 605], ["Standard", 473, 583], ["Simples", 440, 550]] as const) {
      const id = randomUUID(), roomId = randomUUID();
      const fixtureName = `${name} ${code}`;
      await pool.query(`INSERT INTO categories (id,name,price,couple_price,half_board_price,rate_valid_from,rate_valid_until,tariff_catalog_code)
        VALUES ($1,$2,$3,$3,$4,'2026-12-01','2027-03-01',$5)`, [id, fixtureName, breakfast, halfBoard, code]);
      await pool.query("INSERT INTO rooms (id,number,type,capacity,daily_price,status,category_id) VALUES ($1,$2,$3,8,$4,'Disponível',$5)", [roomId, ++number, fixtureName, breakfast, id]);
      categories.push({ id, roomId, breakfast, halfBoard, name: fixtureName });
    }
    const guests = [{ name: "Acompanhante", age: 35 }, { name: "Criança", age: 4 }];
    const payload = (roomId: string) => ({ roomId, clientId, checkInDate: "2026-12-20", checkOutDate: "2026-12-25", guests });
    for (const category of categories) {
      for (const mealPlan of ["breakfast", "half_board"] as const) {
        const quote = await request("/reservations/quote", { ...payload(category.roomId), mealPlan });
        assert.equal(quote.status, 200, JSON.stringify(quote.body));
        assert.equal(quote.body.pricing.totalPrice, (mealPlan === "breakfast" ? category.breakfast : category.halfBoard) * 5 + 100);
        assert.equal(quote.body.pricing.additionalStayTotal, 100);
        assert.equal(quote.body.pricing.additionalDailyTotal, 0);
        // Resumo linha a linha: o adulto completa o casal; a criança de 4 anos paga a taxa por hospedagem.
        assert.deepEqual(quote.body.additionalGuests.map((g: { name: string; age: number; amount: number; basis: string; rule: { minAge: number; maxAge: number } }) =>
          [g.name, g.age, g.amount, g.basis, g.rule.minAge, g.rule.maxAge]), [["Criança", 4, 100, "per_stay", 3, 5]]);
      }
    }
    const standard = categories[2];
    const body = { ...payload(standard.roomId), idempotencyKey: randomUUID() };
    const created = await request("/reservations", body);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.totalPrice, 2465);
    assert.equal(created.body.pricing.additionalStayTotal, 100);
    const id = created.body.id;
    assert.equal((await request("/reservations", body)).status, 200);
    assert.equal((await request("/reservations", { ...body, mealPlan: "half_board" })).status, 409);

    await pool.query("UPDATE categories SET price=999,couple_price=999 WHERE id=$1", [standard.id]);
    const savedQuote = await request("/reservations/quote", { ...payload(standard.roomId), reservationId: id });
    assert.equal(savedQuote.status, 200);
    assert.equal(savedQuote.body.pricing.totalPrice, 2465, "O catálogo alterado não muda o snapshot.");
    const updated = await request(`/reservations/${id}`, { ...payload(standard.roomId), version: 1 }, "PUT");
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.totalPrice, 2465);
    const changedMeal = await request(`/reservations/${id}`, { ...payload(standard.roomId), version: 2, mealPlan: "half_board" }, "PUT");
    assert.equal(changedMeal.status, 200, JSON.stringify(changedMeal.body));
    assert.equal(changedMeal.body.totalPrice, 3015);
    assert.equal(changedMeal.body.pricing.mealPlan, "half_board");
    const read = await request(`/reservations/${id}`, undefined, "GET");
    assert.equal(read.body.pricing.additionalStayTotal, 100);
    const listed = await request("/reservations?pageSize=100", undefined, "GET");
    assert.equal(listed.body.items.find((item: { id: string }) => item.id === id).pricing.mealPlan, "half_board");

    const outside = await request("/reservations/quote", { ...payload(categories[0].roomId), checkInDate: "2027-03-01", checkOutDate: "2027-03-06" });
    // Fora da validade a reserva continua liberada, pela diária atual da categoria.
    assert.equal(outside.status, 200, JSON.stringify(outside.body));
    assert.equal(outside.body.pricing.totalPrice, categories[0].breakfast * 5 + 100);
    const tooMany = await request("/reservations/quote", { ...payload(categories[0].roomId), guests: Array.from({ length: 10 }, () => ({ name: "Extra", age: 18 })) });
    // Quarto para 8: até 10 com colchão extra; 11 é demais.
    assert.equal(tooMany.status, 400);

    const facts = await buildConversationFacts(randomUUID(), { checkIn: "2026-12-26", checkOut: "2026-12-31", adults: 2, childrenAges: [4] });
    assert.ok(facts.prices.some((price) => price.category === `${categories[0].name} — só café — tarifa padrão` && price.total === "2740.00"));
    assert.ok(facts.prices.some((price) => price.category === `${categories[0].name} — meia pensão — tarifa padrão` && price.total === "3290.00"));
    // A IA também cota fora da validade, pela diária atual (2027-03-01..06 = 5 noites só café + criança de 4 anos).
    const outsideFacts = await buildConversationFacts(randomUUID(), { checkIn: "2027-03-01", checkOut: "2027-03-06", adults: 2, childrenAges: [4] });
    assert.ok(outsideFacts.prices.some((price) => price.category === `${categories[0].name} — só café — tarifa padrão` && price.total === (categories[0].breakfast * 5 + 100).toFixed(2)), JSON.stringify(outsideFacts.prices));
    const available = await request("/rooms/availability?checkIn=2026-12-26&checkOut=2026-12-31&guestCount=2", undefined, "GET");
    assert.equal(available.status, 200);
    const quoted = available.body.find((room: { id: string }) => room.id === categories[0].roomId);
    assert.equal(quoted.pricingQuotes.half_board.totalPrice, 3190);

    // Diária especial com fim de semana de até 3 diárias: sexta 15/01 a domingo 17/01 cota a especial, com a diária detalhada.
    const simples = categories[3];
    const plan = await request("/rate-plans", {
      name: `Festas ${code}`, billingMode: "daily", minimumNights: 1, active: true, weekendMaxNights: 3,
      festiveFrom: "2026-12-20", festiveUntil: "2027-01-05",
      rates: [{ categoryId: simples.id, mealPlan: "breakfast", occupancy: "couple", amount: 484 }]
    });
    assert.equal(plan.status, 201, JSON.stringify(plan.body));
    const weekend = await buildConversationFacts(randomUUID(), { checkIn: "2027-01-15", checkOut: "2027-01-17", adults: 2, childrenAges: [8] });
    assert.equal(weekend.stay.checkInWeekday, "sexta-feira");
    const weekendSimples = weekend.prices.find((price) => price.categoryName === simples.name && price.mealPlan === "breakfast");
    assert.deepEqual(
      [weekendSimples?.ratePlan, weekendSimples?.base, weekendSimples?.additionals, weekendSimples?.dailyTotal, weekendSimples?.total, weekendSimples?.roomsFree],
      [`Festas ${code}`, { occupancy: "casal", perNight: "484.00" }, [{ label: "criança de 8 anos", perNight: "120.00" }], "604.00", "1208.00", 1],
      JSON.stringify(weekend.prices)
    );
    // Sem valor especial para a categoria ou o regime: tabela padrão.
    assert.equal(weekend.prices.find((price) => price.categoryName === simples.name && price.mealPlan === "half_board")?.ratePlan, null);
    assert.equal(weekend.prices.find((price) => price.categoryName === categories[1].name && price.mealPlan === "breakfast")?.ratePlan, null);
    // Hóspede pediu o Simples: ele vem primeiro, e as outras categorias com vaga continuam para a alternativa.
    const asked = await buildConversationFacts(randomUUID(), { checkIn: "2027-01-15", checkOut: "2027-01-17", adults: 2, childrenAges: [8], requests: [`categoria: ${simples.name}`] });
    assert.equal(asked.booking.category?.id, simples.id);
    assert.equal(asked.prices[0].categoryName, simples.name);
    assert.equal(asked.availability[0].category, simples.name);
    assert.deepEqual(new Set(asked.prices.map((price) => price.categoryName)), new Set(categories.map((category) => category.name)));
    // Cinco diárias em fevereiro: tabela padrão.
    const longStay = await buildConversationFacts(randomUUID(), { checkIn: "2027-02-08", checkOut: "2027-02-13", adults: 2, childrenAges: [8] });
    const longSimples = longStay.prices.find((price) => price.categoryName === simples.name && price.mealPlan === "breakfast");
    assert.deepEqual([longSimples?.ratePlan, longSimples?.dailyTotal, longSimples?.total], [null, "560.00", "2800.00"]);
    // Entrada nas festas com 6 diárias: especial na estadia inteira.
    const festive = await buildConversationFacts(randomUUID(), { checkIn: "2026-12-28", checkOut: "2027-01-03", adults: 2, childrenAges: [8] });
    assert.equal(festive.prices.find((price) => price.categoryName === simples.name && price.mealPlan === "breakfast")?.total, ((484 + 120) * 6).toFixed(2));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  }
});
