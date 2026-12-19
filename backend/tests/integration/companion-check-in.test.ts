import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { formatHotelDate } from "../../src/utils/reservation.js";

type Guest = { id: string; name: string; age: number | null; birthDate: string | null; cpf: string; document: string;
  guardian: string | null; pricingRuleId: string | null; authorization: { checkedAt: string; checkedBy: string } | null };
type Body = { id: string; version: number; status: string; totalPrice: number; guests: Guest[]; message?: string; pricing: { additionalDailyTotal: number } };

test("check-in exige identificação dos acompanhantes e vínculo dos menores, sem mudar a diária manual", async () => {
  assert.ok(process.env.DB_NAME?.endsWith("_test"), "Execute somente em banco descartável terminado em _test.");
  await initializeDatabase();
  const userId = randomUUID(), clientId = randomUUID(), roomId = randomUUID(), categoryId = randomUUID(), ruleId = randomUUID();
  await pool.query("INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,'Recepção Teste',$2,'fixture','receptionist')", [userId, `${userId}@example.test`]);
  await pool.query("INSERT INTO clients (id,full_name,cpf,email,fone,cep) VALUES ($1,'Titular Família',NULL,'','48999990000','88010001')", [clientId]);
  await pool.query("INSERT INTO categories (id,name,price,single_price,couple_price) VALUES ($1,$2,400,400,400)", [categoryId, `Acomp ${categoryId}`]);
  const roomNumber = Number(BigInt(`0x${roomId.replaceAll("-", "")}`) % 90_000_000n) + 10_000_000;
  await pool.query("INSERT INTO rooms (id,number,type,capacity,daily_price,status,category_id) VALUES ($1,$2,'Teste',4,400,'Disponível',$3)", [roomId, roomNumber, categoryId]);
  await pool.query("INSERT INTO pricing_rules (id,name,description,min_age,max_age,price) VALUES ($1,$2,'Criança',3,11,50)", [ruleId, `Acomp ${ruleId}`]);
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}` };
  async function call(path: string, body?: unknown, method = "POST") {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() as Body };
  }
  const today = new Date();
  const checkInDate = formatHotelDate(new Date(today.getTime() - 86_400_000));
  const checkOutDate = formatHotelDate(new Date(today.getTime() + 2 * 86_400_000));
  const year = Number(checkInDate.slice(0, 4));
  const stay = { clientId, roomId, checkInDate, checkOutDate };
  const checkIn = (id: string, version: number) =>
    call(`/reservations/${id}/transitions`, { targetStatus: "EmAndamento", checkInFormWaiver: { reason: "teste sem ficha" }, version, idempotencyKey: randomUUID() });

  try {
    // Nascimento manda na idade: 30 anos informado, mas nasceu há 5 → criança com adicional.
    const quote = await call("/reservations/quote", { ...stay, guests: [{ name: "", age: 30, birthDate: `${year - 5}-01-01`, pricingRuleId: ruleId }] });
    assert.equal(quote.status, 200, JSON.stringify(quote.body));
    assert.equal(quote.body.pricing.additionalDailyTotal, 50);
    assert.equal((await call("/reservations/quote", { ...stay, guests: [{ name: "", age: 5, birthDate: `${year + 1}-01-01` }] })).status, 400);
    assert.equal((await call("/reservations/quote", { ...stay, guests: [{ name: "", age: 30, cpf: "123.456.789-00" }] })).status, 400);

    const created = await call("/reservations", {
      ...stay, guests: [{ name: "", age: 35 }, { name: "", age: 8, pricingRuleId: ruleId }],
      dailyRateOverride: 900, priceOverrideReason: "Valor fechado da família", idempotencyKey: randomUUID()
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.id;
    assert.equal(created.body.totalPrice, 2700);
    // A confirmação é feita pelo gerente; aqui o banco faz esse papel.
    await pool.query("UPDATE reservations SET status='Confirmada' WHERE id=$1", [id]);

    const put = (version: number, guests: unknown[]) => call(`/reservations/${id}`, { ...stay, guests, version }, "PUT");
    const adult = { name: "Ana Família", age: 35, birthDate: `${year - 35}-01-01`, cpf: "529.982.247-25" };
    let current = await put(1, [adult, { name: "Lia Família", age: 8, birthDate: `${year - 8}-01-01`, pricingRuleId: ruleId }]);
    assert.equal(current.status, 200, JSON.stringify(current.body));
    let blocked = await checkIn(id, current.body.version);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message ?? "", /CPF ou outro documento de Lia Família/);

    const [ana, lia] = current.body.guests;
    assert.equal(ana.cpf, "***.***.***-25");
    current = await put(current.body.version, [
      { id: ana.id, name: ana.name, age: 35, birthDate: ana.birthDate, cpf: ana.cpf },
      { id: lia.id, name: lia.name, age: 8, birthDate: lia.birthDate, document: "Certidão 123", guardian: "authorized", pricingRuleId: ruleId }
    ]);
    assert.equal(current.status, 200, JSON.stringify(current.body));
    blocked = await checkIn(id, current.body.version);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message ?? "", /autorização dos pais de Lia Família/);

    current = await put(current.body.version, [
      { id: ana.id, name: ana.name, age: 35, cpf: ana.cpf },
      { id: lia.id, name: lia.name, age: 8, guardian: "authorized", authorizationChecked: true, pricingRuleId: ruleId }
    ]);
    assert.equal(current.status, 200, JSON.stringify(current.body));
    assert.equal(current.body.totalPrice, 2700);
    assert.deepEqual(current.body.guests.map((g) => g.id), [ana.id, lia.id]);
    assert.equal(current.body.guests[1].document, "Certidão 123");
    assert.equal(current.body.guests[1].authorization?.checkedBy, "Recepção Teste");
    const stored = await pool.query("SELECT cpf, birth_date::text AS birth_date FROM reservation_guests WHERE id=$1", [ana.id]);
    assert.deepEqual(stored.rows[0], { cpf: "52998224725", birth_date: `${year - 35}-01-01` });

    // Titular sem CEP não entra; quem mora fora do Brasil precisa do país.
    await pool.query("UPDATE clients SET cep='' WHERE id=$1", [clientId]);
    blocked = await checkIn(id, current.body.version);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message ?? "", /CEP do titular/);
    await pool.query("UPDATE clients SET lives_abroad=TRUE WHERE id=$1", [clientId]);
    blocked = await checkIn(id, current.body.version);
    assert.match(blocked.body.message ?? "", /país do titular/);
    await pool.query("UPDATE clients SET country='Argentina' WHERE id=$1", [clientId]);

    const hosted = await checkIn(id, current.body.version);
    assert.equal(hosted.status, 200, JSON.stringify(hosted.body));
    assert.equal(hosted.body.status, "EmAndamento");
    assert.equal(hosted.body.totalPrice, 2700);

    // Hospedado: quem entra agora passa pela regra completa.
    const keep = current.body.guests.map((g) => ({ id: g.id, name: g.name, age: g.age, pricingRuleId: g.pricingRuleId }));
    const newcomer = await put(hosted.body.version, [...keep, { name: "Teo Família", age: 4, birthDate: `${year - 4}-01-01`, document: "Certidão 456", pricingRuleId: ruleId }]);
    assert.equal(newcomer.status, 409);
    assert.match(newcomer.body.message ?? "", /vínculo de Teo Família/);

    // Quem já estava hospedado antes da regra (sem nascimento) continua editável.
    await pool.query("UPDATE reservation_guests SET birth_date=NULL, document='' WHERE id=$1", [lia.id]);
    const legacy = await put(hosted.body.version, keep);
    assert.equal(legacy.status, 200, JSON.stringify(legacy.body));
    assert.equal(legacy.body.totalPrice, 2700);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
