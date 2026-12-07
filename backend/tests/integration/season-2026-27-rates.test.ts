import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { applySeason202627Rates, HOLIDAY_PLAN_NAME, SEASON_CATALOG_CODE } from "../../src/db/activate-season-2026-27-rates.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("temporada 2026/2027: script aplica valores da folha e a tarifa Natal e Ano Novo", async () => {
  assert.ok(process.env.DB_NAME?.endsWith("_test"), "Executar somente em banco descartável terminado em _test.");
  await initializeDatabase();
  // A importação real só roda no banco portal_hotel; aqui basta o recorte da tabela de catálogo.
  const ddl = readFileSync(new URL("../../src/db/imports/marazul-summer-tariffs-2026-10-26.sql", import.meta.url), "utf8");
  await pool.query(ddl.slice(ddl.indexOf("CREATE TABLE IF NOT EXISTS hotel_seasonal_rate_catalogs"), ddl.indexOf("COMMENT ON TABLE")));
  await pool.query(`INSERT INTO hotel_seasonal_rate_catalogs (code,name,currency,season_months,check_in_time,check_out_time,usage_status,payload)
    VALUES ($1,'Verão','BRL','{12,1,2}','14:00','12:00','reference_only','{}')`, [SEASON_CATALOG_CODE]);

  // Estado da produção em 2026-12-07: valores de Natal/Ano Novo como padrão e adicionais antigos.
  const rooms = new Map<string, string>();
  let number = 9100000;
  for (const [name, breakfast, halfBoard, single] of [
    ["Super Luxo", 528, 638, null], ["Luxo", 495, 605, null], ["Standard", 473, 583, 349], ["Simples", 440, 550, 286]
  ] as const) {
    const id = randomUUID(), roomId = randomUUID();
    await pool.query(`INSERT INTO categories (id,name,price,couple_price,half_board_price,single_price,tariff_catalog_code)
      VALUES ($1,$2,$3,$3,$4,$5,$6)`, [id, name, breakfast, halfBoard, single, SEASON_CATALOG_CODE]);
    await pool.query("INSERT INTO rooms (id,number,type,capacity,daily_price,status,category_id) VALUES ($1,$2,$3,4,$4,'Disponível',$5)",
      [roomId, ++number, name, breakfast, id]);
    rooms.set(name, roomId);
  }
  for (const [min, max, amount, basis] of [[0, 2, 0, "per_daily"], [3, 5, 100, "per_stay"], [6, 11, 120, "per_daily"], [12, 120, 200, "per_daily"]] as const) {
    await pool.query("INSERT INTO pricing_rules (id,name,description,min_age,max_age,price,billing_basis,catalog_code) VALUES ($1,$2,'Antes',$3,$4,$5,$6,$7)",
      [randomUUID(), `Verão — ${min}`, min, max, amount, basis, SEASON_CATALOG_CODE]);
  }

  for (let run = 0; run < 2; run++) { // Rodar duas vezes não duplica a tarifa especial.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await applySeason202627Rates(client);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  const plans = (await pool.query("SELECT id, version FROM rate_plans WHERE name = $1", [HOLIDAY_PLAN_NAME])).rows;
  assert.equal(plans.length, 1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM rate_plan_prices WHERE plan_id = $1", [plans[0].id])).rows[0].n, 16);

  const user = (await pool.query("SELECT id,email,role FROM users WHERE role='admin' LIMIT 1")).rows[0];
  assert.ok(user);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken(user)}` };
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const clientId = randomUUID();
  await pool.query("INSERT INTO clients (id,full_name,cpf,email,fone) VALUES ($1,'Fixture Temporada','00000000001',$2,'00000000000')",
    [clientId, `${clientId}@example.invalid`]);

  async function quote(room: string, checkInDate: string, checkOutDate: string, guests: Array<{ name: string; age: number }>,
    mealPlan: "breakfast" | "half_board", holiday = false) {
    const body = { roomId: rooms.get(room), clientId, checkInDate, checkOutDate, guests, mealPlan,
      ...(holiday ? { ratePlanId: plans[0].id, ratePlanVersion: plans[0].version } : {}) };
    const response = await fetch(`http://127.0.0.1:${address!.port}/api/reservations/quote`, { method: "POST", headers, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  }
  const total = async (...args: Parameters<typeof quote>) => {
    const result = await quote(...args);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body.pricing.totalPrice;
  };
  const partner = { name: "Acompanhante", age: 35 };

  try {
    assert.equal(await total("Simples", "2027-01-10", "2027-01-12", [partner], "breakfast"), 800);
    assert.equal(await total("Simples", "2026-12-24", "2026-12-26", [partner], "half_board", true), 1100);
    assert.equal(await total("Standard", "2027-01-10", "2027-01-11", [], "half_board"), 318);
    assert.equal(await total("Standard", "2026-12-24", "2026-12-25", [], "half_board", true), 318);
    assert.equal(await total("Simples", "2027-01-10", "2027-01-11", [], "half_board"), 300);
    assert.equal(await total("Simples", "2027-01-10", "2027-01-11", [], "breakfast"), 240);
    assert.equal(await total("Luxo", "2027-01-10", "2027-01-11", [], "breakfast"), 450);
    assert.equal(await total("Luxo", "2026-12-24", "2026-12-25", [], "half_board", true), 605);
    assert.equal(await total("Standard", "2027-01-10", "2027-01-13", [partner, { name: "Criança", age: 4 }], "breakfast"), 1380);
    assert.equal(await total("Standard", "2027-01-10", "2027-01-13", [partner, { name: "Criança", age: 4 }], "half_board"), 1740);
    assert.equal(await total("Super Luxo", "2027-01-10", "2027-01-11", [partner, { name: "Bebê", age: 1 }], "breakfast"), 480);
    // Sem período: a recepção pode aplicar a tarifa de Natal e Ano Novo em qualquer data.
    assert.equal(await total("Simples", "2027-01-10", "2027-01-12", [partner], "breakfast", true), 880);
    const plan = (await pool.query("SELECT valid_from, valid_until FROM rate_plans WHERE id = $1", [plans[0].id])).rows[0];
    assert.deepEqual([plan.valid_from, plan.valid_until], [null, null]);
  } finally {
    server.close();
    await pool.end();
  }
});
