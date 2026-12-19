import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";
import { formatHotelDate, hotelCivilDateToUtc } from "../../src/utils/reservation.js";

type Body = { status?: string; version?: number; message?: string; details?: { code?: string; occupant?: { name: string } } };

test("check-in avisa quando o hóspede anterior ainda está no quarto e segue com a confirmação", async () => {
  assert.ok(process.env.DB_NAME?.endsWith("_test"), "Execute somente em banco descartável terminado em _test.");
  await initializeDatabase();
  const userId = randomUUID(), categoryId = randomUUID(), roomId = randomUUID();
  const leavingClient = randomUUID(), arrivingClient = randomUUID();
  const leaving = randomUUID(), arriving = randomUUID();
  await pool.query("INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,'Recepção Teste',$2,'fixture','receptionist')", [userId, `${userId}@example.test`]);
  await pool.query("INSERT INTO categories (id,name,price,single_price,couple_price) VALUES ($1,$2,100,100,100)", [categoryId, `Ocupado ${categoryId}`]);
  const roomNumber = Number(BigInt(`0x${roomId.replaceAll("-", "")}`) % 90_000_000n) + 10_000_000;
  await pool.query("INSERT INTO rooms (id,number,type,capacity,daily_price,status,category_id) VALUES ($1,$2,'Teste',2,100,'Disponível',$3)", [roomId, roomNumber, categoryId]);
  await pool.query("INSERT INTO clients (id,full_name,cpf,email,fone,cep) VALUES ($1,'Bruno Saindo',NULL,'','48999990001','88010001'), ($2,'Clara Chegando',NULL,'','48999990002','88010001')", [leavingClient, arrivingClient]);

  // Bruno sai hoje às 12h e ainda não fez check-out; Clara entra hoje às 14h.
  const now = new Date();
  const yesterday = formatHotelDate(new Date(now.getTime() - 86_400_000));
  const today = formatHotelDate(now);
  const tomorrow = formatHotelDate(new Date(now.getTime() + 86_400_000));
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1,$2,$3,$4,$5,'EmAndamento',100), ($6,$2,$7,$8,$9,'Confirmada',100)`,
    [leaving, roomId, leavingClient, hotelCivilDateToUtc(yesterday, 14), hotelCivilDateToUtc(today, 12),
      arriving, arrivingClient, hotelCivilDateToUtc(today, 14), hotelCivilDateToUtc(tomorrow, 12)]
  );

  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ id: userId, email: `${userId}@example.test`, role: "receptionist" })}` };
  async function checkIn(body: Record<string, unknown>) {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${arriving}/transitions`, {
      method: "POST", headers, body: JSON.stringify({ targetStatus: "EmAndamento", checkInFormWaiver: { reason: "teste sem ficha" }, version: 1, idempotencyKey: randomUUID(), ...body })
    });
    return { status: response.status, body: await response.json() as Body };
  }

  try {
    const warned = await checkIn({});
    assert.equal(warned.status, 409, JSON.stringify(warned.body));
    assert.equal(warned.body.details?.code, "ROOM_OCCUPIED");
    assert.equal(warned.body.details?.occupant?.name, "Bruno Saindo");
    assert.match(warned.body.message ?? "", /ocupado por Bruno Saindo/);

    const confirmed = await checkIn({ confirmOccupiedRoom: true });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.equal(confirmed.body.status, "EmAndamento");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  }
});
