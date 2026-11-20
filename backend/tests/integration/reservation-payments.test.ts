import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { signAccessToken } from "../../src/utils/jwt.js";

test("pagamento é idempotente, limitado ao saldo e não muda o status", async () => {
  await initializeDatabase();
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  const user = await pool.query<{ id: string; email: string; role: "admin" | "receptionist" }>(`SELECT id, email, role FROM users ORDER BY (role = 'receptionist') DESC, created_at LIMIT 1`);
  assert.ok(user.rows[0]);
  let insertedReceptionistId: string | undefined;
  if (user.rows[0].role !== "receptionist") {
    insertedReceptionistId = randomUUID();
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Test receptionist', $2, 'test-only', 'receptionist')`,
      [insertedReceptionistId, `receptionist-${insertedReceptionistId}@example.test`]
    );
  }
  const actingReceptionist = user.rows[0].role === "receptionist"
    ? user.rows[0]
    : { id: insertedReceptionistId!, email: `receptionist-${insertedReceptionistId}@example.test`, role: "receptionist" as const };
  const app = createApp();
  const server = await new Promise<import("node:http").Server>((resolve) => { const item = app.listen(0, "127.0.0.1", () => resolve(item)); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken(actingReceptionist)}` };
  try {
    await pool.query(`INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)`, [categoryId, `Pagamento ${categoryId}`]);
    await pool.query(`INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 2, 100, 'Disponível', $3)`, [roomId, Number(String(Date.now()).slice(-8)), categoryId]);
    await pool.query(`INSERT INTO clients (id, full_name, cpf, email, fone) VALUES ($1, 'Cliente Pagamento', $2, $3, '00000000000')`, [clientId, String(Date.now()).slice(-11).padStart(11, "0"), `payment-${clientId}@example.test`]);
    await pool.query(`INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price) VALUES ($1, $2, $3, '2035-04-01T17:00:00Z', '2035-04-02T15:00:00Z', 'Pendente', 100)`, [reservationId, roomId, clientId]);
    const key = randomUUID();
    const request = () => fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments`, {
      method: "POST", headers,
      body: JSON.stringify({ stage: "Confirmacao", method: "Pix", amount: 40, idempotencyKey: key })
    });
    const first = await request();
    assert.equal(first.status, 201);
    const firstBody = await first.json() as { reservation: { payments: Array<{ id: string; amount: number }> } };
    const originalPayment = firstBody.reservation.payments.find((payment) => payment.amount === 40);
    assert.ok(originalPayment);
    const duplicate = await request();
    assert.equal(duplicate.status, 200);
    const duplicateBody = await duplicate.json() as { reservation: { status: string; totalPaid: number; balanceDue: number } };
    assert.equal(duplicateBody.reservation.status, "Pendente");
    assert.equal(duplicateBody.reservation.totalPaid, 40);
    assert.equal(duplicateBody.reservation.balanceDue, 60);
    const checkInPayment = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments`, {
      method: "POST", headers,
      body: JSON.stringify({ stage: "CheckIn", method: "Pix", amount: 10, idempotencyKey: randomUUID() })
    });
    assert.equal(checkInPayment.status, 201);
    const checkInBody = await checkInPayment.json() as { reservation: { status: string; totalPaid: number; balanceDue: number } };
    assert.equal(checkInBody.reservation.status, "Pendente");
    assert.equal(checkInBody.reservation.totalPaid, 50);
    assert.equal(checkInBody.reservation.balanceDue, 50);

    const excessive = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments`, {
      method: "POST", headers,
      body: JSON.stringify({ stage: "CheckIn", method: "Pix", amount: 51, idempotencyKey: randomUUID() })
    });
    assert.equal(excessive.status, 409);

    const receptionistReversal = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments/${originalPayment.id}/reverse`, {
      method: "POST", headers,
      body: JSON.stringify({ amount: 20, reason: "Correção de lançamento", idempotencyKey: randomUUID() })
    });
    assert.equal(receptionistReversal.status, 403);

    const admin = await pool.query<{ id: string; email: string; role: "admin" }>(`SELECT id, email, role FROM users WHERE role = 'admin' LIMIT 1`);
    assert.ok(admin.rows[0]);
    const adminHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken(admin.rows[0])}` };
    const reversal = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments/${originalPayment.id}/reverse`, {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ amount: 20, reason: "Correção de lançamento", idempotencyKey: randomUUID() })
    });
    assert.equal(reversal.status, 201);
    const reversalBody = await reversal.json() as { reservation: { totalPaid: number; balanceDue: number; payments: Array<{ entryType: string; amount: number }> } };
    assert.equal(reversalBody.reservation.totalPaid, 30);
    assert.equal(reversalBody.reservation.balanceDue, 70);
    assert.ok(reversalBody.reservation.payments.some((payment) => payment.entryType === "reversal" && payment.amount === -20));

    const audit = await pool.query<{ actor_user_id: string; target_id: string; details: Record<string, unknown> }>(
      `SELECT actor_user_id, target_id, details FROM audit_events WHERE action = 'payment_reversed' AND target_id = $1`,
      [reservationId]
    );
    assert.equal(audit.rowCount, 1, "o estorno fica no histórico");
    assert.equal(audit.rows[0].actor_user_id, admin.rows[0].id);
    assert.deepEqual(audit.rows[0].details, { paymentId: originalPayment.id, amount: 20, method: "Pix", reason: "Correção de lançamento" });

    // Se o histórico não grava, o estorno é desfeito junto.
    await pool.query(`
      CREATE OR REPLACE FUNCTION audit_events_fail() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'falha simulada do histórico'; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER audit_events_fail BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_fail();
    `);
    try {
      const failed = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments/${originalPayment.id}/reverse`, {
        method: "POST", headers: adminHeaders,
        body: JSON.stringify({ amount: 5, reason: "Sem histórico", idempotencyKey: randomUUID() })
      });
      assert.equal(failed.status, 500);
    } finally {
      await pool.query("DROP TRIGGER IF EXISTS audit_events_fail ON audit_events; DROP FUNCTION IF EXISTS audit_events_fail();");
    }
    const reversals = await pool.query(`SELECT 1 FROM reservation_payments WHERE reservation_id = $1 AND entry_type = 'reversal'`, [reservationId]);
    assert.equal(reversals.rowCount, 1, "o estorno sem histórico não ficou");

    // O Administrador estorna como o Gerente.
    const owner = await pool.query<{ id: string; email: string }>(`SELECT id, email FROM users WHERE role = 'platform_admin' AND active LIMIT 1`);
    assert.ok(owner.rows[0]);
    const ownerReversal = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments/${originalPayment.id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${signAccessToken({ ...owner.rows[0], role: "platform_admin" })}` },
      body: JSON.stringify({ amount: 5, reason: "Ajuste do dono", idempotencyKey: randomUUID() })
    });
    assert.equal(ownerReversal.status, 201);
    const ownerAudit = await pool.query(`SELECT 1 FROM audit_events WHERE action = 'payment_reversed' AND actor_user_id = $1 AND target_id = $2`, [owner.rows[0].id, reservationId]);
    assert.equal(ownerAudit.rowCount, 1);

    const excessiveReversal = await fetch(`http://127.0.0.1:${address.port}/api/reservations/${reservationId}/payments/${originalPayment.id}/reverse`, {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ amount: 21, reason: "Estorno acima do restante", idempotencyKey: randomUUID() })
    });
    assert.equal(excessiveReversal.status, 409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.query(`ALTER TABLE reservation_events DISABLE TRIGGER reservation_events_append_only`);
    await pool.query(`DELETE FROM reservation_events WHERE reservation_id = $1`, [reservationId]);
    await pool.query(`ALTER TABLE reservation_events ENABLE TRIGGER reservation_events_append_only`);
    await pool.query(`DELETE FROM reservation_payments WHERE reservation_id = $1`, [reservationId]);
    await pool.query(`DELETE FROM reservations WHERE id = $1`, [reservationId]);
    await pool.query(`DELETE FROM rooms WHERE id = $1`, [roomId]);
    await pool.query(`DELETE FROM clients WHERE id = $1`, [clientId]);
    await pool.query(`DELETE FROM categories WHERE id = $1`, [categoryId]);
    if (insertedReceptionistId) await pool.query(`DELETE FROM users WHERE id = $1`, [insertedReceptionistId]);
    await pool.end();
  }
});
