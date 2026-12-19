import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";
import { statementTermFor } from "../../src/modules/stay-statement/signature.service.js";
import { loadStatementData } from "../../src/modules/stay-statement/statement.service.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "admin" | "receptionist";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["admin", "receptionist"] as Role[]) {
    const id = randomUUID();
    const email = `extrato-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Extrato ${role}`, email, role]);
    users[role] = { id, token: signAccessToken({ id, email, role }) };
  }
  const app = createApp();
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}/api`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

function api(path: string, role: Role | null = "receptionist", method = "GET", body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(role ? { Authorization: `Bearer ${users[role].token}` } : {}),
      "Content-Type": "application/json"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

let roomNumber = 7000;

/** Reserva com titular de CPF completo e um acompanhante menor com CPF. */
async function reservationFixture(status: string, total = 500) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Luxo ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 3, 100, 'Disponível', $3)",
    [roomId, roomNumber++, categoryId]);
  await pool.query(
    "INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164) VALUES ($1, 'Mariana Exemplo Souza', $2, $3, '(51) 99999-0000', NULL)",
    [clientId, String(10000000000 + Math.floor(Math.random() * 8e10)), `extrato-${clientId}@example.test`]
  );
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, now() - interval '2 day', now() + interval '1 day', $4, $5)`,
    [reservationId, roomId, clientId, status, total]
  );
  await pool.query(
    "INSERT INTO reservation_guests (id, reservation_id, name, age, cpf) VALUES ($1, $2, 'Lia Exemplo Souza', 7, '98765432100')",
    [randomUUID(), reservationId]
  );
  const cpf = (await pool.query<{ cpf: string }>("SELECT cpf FROM clients WHERE id = $1", [clientId])).rows[0].cpf;
  return { reservationId, clientId, cpf };
}

async function launch(reservationId: string, itemName: string, quantity: number) {
  const items = await (await api("/consumption-items")).json() as Array<{ id: string; name: string }>;
  const item = items.find((candidate) => candidate.name === itemName)!;
  const response = await api(`/reservations/${reservationId}/consumptions`, "receptionist", "POST", { itemId: item.id, quantity, idempotencyKey: randomUUID() });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function pay(reservationId: string, amount: number) {
  await pool.query(
    "INSERT INTO reservation_payments (id, reservation_id, stage, method, amount) VALUES ($1, $2, 'CheckIn', 'Pix', $3)",
    [randomUUID(), reservationId, amount]
  );
}

test("extrato em PDF: conta igual à da reserva, sem cancelado e com CPF só do titular", async () => {
  const { reservationId, cpf } = await reservationFixture("EmAndamento");
  await launch(reservationId, "Coca-Cola lata 350 ml", 2);
  const wrong = await launch(reservationId, "Água mineral 500 ml", 1);
  assert.equal((await api(`/reservations/${reservationId}/consumptions/${wrong.id}/cancel`, "receptionist", "POST", { reason: "quarto errado" })).status, 200);
  await pay(reservationId, 500);

  const response = await api(`/reservations/${reservationId}/statement.pdf`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-disposition") ?? "", /attachment; filename="extrato-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf"/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  // O portal (outra origem em dev) precisa ler o nome do arquivo.
  const fromPortal = await fetch(`${base}/reservations/${reservationId}/statement.pdf`, {
    headers: { Authorization: `Bearer ${users.receptionist.token}`, Origin: env.CORS_ORIGINS.split(",")[0].trim() }
  });
  assert.match(fromPortal.headers.get("access-control-expose-headers") ?? "", /Content-Disposition/);

  const data = await loadStatementData(reservationId, { kind: "blank" });
  const detail = await (await api(`/reservations/${reservationId}`)).json() as { balanceDue: number };
  assert.deepEqual(
    [data.dailyTotal, data.consumptionsTotal, data.paidTotal, data.balanceDue],
    [500, 14, 500, 14]
  );
  assert.equal(data.balanceDue, detail.balanceDue, "saldo do extrato = saldo da reserva");
  assert.deepEqual(data.consumptions.map((item) => [item.itemName, item.quantity, item.amount]), [["Coca-Cola lata 350 ml", 2, 14]]);
  assert.equal(data.holder.cpf, `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`, "CPF completo do titular");
  assert.deepEqual(data.companions, ["Lia Exemplo Souza"]);
  assert.ok(!JSON.stringify(data).includes("98765432100"), "sem CPF do acompanhante");
  assert.equal(data.term.kind, "blank", "com consumo, o termo aparece");
});

test("extrato: sem consumo não tem termo; antes do check-in e reserva inexistente recusam", async () => {
  const { reservationId } = await reservationFixture("Concluída");
  assert.equal((await api(`/reservations/${reservationId}/statement.pdf`, "admin")).status, 200);
  assert.equal((await loadStatementData(reservationId, { kind: "blank" })).term.kind, "none");

  const confirmed = await reservationFixture("Confirmada");
  assert.equal((await api(`/reservations/${confirmed.reservationId}/statement.pdf`)).status, 409);
  assert.equal((await api(`/reservations/${randomUUID()}/statement.pdf`)).status, 404);
  assert.equal((await api(`/reservations/${reservationId}/statement.pdf`, null)).status, 401);
});

/** PNG branco 600×200 com um traço, do jeito que o canvas da página exporta. */
function signaturePng(): string {
  const width = 600, height = 200;
  const raw = Buffer.alloc((width * 3 + 1) * height, 0xff);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    if (y > 90 && y < 110) for (let x = 100; x < 500; x++) raw.fill(0x20, y * (width * 3 + 1) + 1 + x * 3, y * (width * 3 + 1) + 4 + x * 3);
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function requestLink(reservationId: string) {
  const response = await api(`/reservations/${reservationId}/statement/signature-requests`, "receptionist", "POST");
  assert.equal(response.status, 201);
  const body = await response.json() as { url: string; expiresAt: string };
  const token = /\/assinar\/([A-Za-z0-9_-]{43})$/.exec(body.url)?.[1];
  assert.ok(token, body.url);
  return token;
}

const view = (token: string) => api("/public/statement-signature/view", null, "POST", { token });
const sign = (token: string, signature = signaturePng()) => api("/public/statement-signature/sign", null, "POST", { token, signature });
const signatureState = async (reservationId: string) =>
  (await (await api(`/reservations/${reservationId}/statement/signature`)).json() as { state: string }).state;

test("assinatura pelo celular: link de uso único, sem login, com CPF e sem contato", async () => {
  const confirmed = await reservationFixture("Confirmada");
  assert.equal((await api(`/reservations/${confirmed.reservationId}/statement/signature-requests`, "receptionist", "POST")).status, 409);
  const { reservationId, cpf } = await reservationFixture("EmAndamento");
  assert.equal((await api(`/reservations/${reservationId}/statement/signature-requests`, "receptionist", "POST")).status, 409, "sem consumo");
  assert.equal(await signatureState(reservationId), "not_required");
  await launch(reservationId, "Coca-Cola lata 350 ml", 2);
  assert.equal(await signatureState(reservationId), "none");

  const first = await requestLink(reservationId);
  const token = await requestLink(reservationId);
  assert.equal((await view(first)).status, 410, "pedido novo revoga o anterior");
  assert.equal(await signatureState(reservationId), "pending");

  const page = await view(token);
  assert.equal(page.status, 200);
  const shown = await page.json() as Record<string, unknown> & { holder: { cpf: string }; termText: string; consumptionsTotal: number };
  const formatted = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
  assert.equal(shown.holder.cpf, formatted);
  assert.match(shown.termText, new RegExp(`CPF ${formatted.replace(/\./g, "\\.")}`));
  assert.equal(shown.consumptionsTotal, 14);
  const text = JSON.stringify(shown);
  for (const hidden of ["99999-0000", "@example.test", "Lia Exemplo"]) assert.ok(!text.includes(hidden), `não mostra ${hidden}`);

  assert.equal((await view("curto")).status, 400);
  assert.equal((await view("A".repeat(43))).status, 404);
  assert.equal((await sign(token, `data:image/png;base64,${Buffer.from("não é png".repeat(20)).toString("base64")}`)).status, 400);

  const signed = await sign(token);
  assert.equal(signed.status, 200);
  assert.equal(await signatureState(reservationId), "signed");
  assert.equal((await view(token)).status, 404, "link usado não abre de novo");
  assert.equal((await sign(token)).status, 404);
  assert.equal((await statementTermFor(reservationId)).kind, "signed");
  assert.equal((await api(`/reservations/${reservationId}/statement.pdf`)).status, 200, "PDF com a imagem da assinatura");

  const stored = (await pool.query<{ signer_ip: string; content_hash: string; consumptions_total: string }>(
    "SELECT signer_ip, content_hash, consumptions_total::text FROM stay_statement_signatures WHERE reservation_id = $1 AND status = 'signed'", [reservationId]
  )).rows[0];
  assert.ok(stored.signer_ip && /^[0-9a-f]{64}$/.test(stored.content_hash));
  assert.equal(stored.consumptions_total, "14.00");
  const events = (await pool.query<{ action: string }>("SELECT action FROM reservation_events WHERE reservation_id = $1 ORDER BY created_at", [reservationId])).rows.map((row) => row.action);
  assert.ok(events.includes("statement_signature_requested") && events.includes("statement_signed"));

  // Consumo novo depois da assinatura: ela deixa de valer.
  await launch(reservationId, "Água mineral 500 ml", 1);
  assert.equal(await signatureState(reservationId), "stale");
  assert.equal((await statementTermFor(reservationId)).kind, "blank");
});

test("link deixa de valer: consumo depois do pedido, vencido ou hóspede fora de casa", async () => {
  const { reservationId } = await reservationFixture("EmAndamento");
  await launch(reservationId, "Coca-Cola 600 ml", 1);

  const changed = await requestLink(reservationId);
  const extra = await launch(reservationId, "Água mineral 500 ml", 1);
  assert.equal((await view(changed)).status, 410);
  assert.equal((await api(`/reservations/${reservationId}/consumptions/${extra.id}/cancel`, "receptionist", "POST", { reason: "engano" })).status, 200);
  assert.equal((await view(changed)).status, 200, "com os mesmos consumos de antes volta a valer");

  const expired = await requestLink(reservationId);
  await pool.query("UPDATE stay_statement_signatures SET expires_at = now() - interval '1 minute' WHERE reservation_id = $1 AND status = 'pending'", [reservationId]);
  assert.equal((await view(expired)).status, 410);
  assert.equal((await sign(expired)).status, 410);

  const left = await requestLink(reservationId);
  await pool.query("UPDATE reservations SET status = 'Concluída' WHERE id = $1", [reservationId]);
  assert.equal((await view(left)).status, 410);
});

async function checkOut(reservationId: string, extra: Record<string, unknown> = {}) {
  const detail = await (await api(`/reservations/${reservationId}`)).json() as { version: number };
  return api(`/reservations/${reservationId}/transitions`, "receptionist", "POST", {
    targetStatus: "Concluída", version: detail.version, idempotencyKey: randomUUID(), ...extra
  });
}

test("check-out com consumo exige o termo; assinado, não assinado ou sem consumo concluem", async () => {
  // Sem o termo: 409 e a reserva continua hospedada.
  const pending = await reservationFixture("EmAndamento");
  await launch(pending.reservationId, "Coca-Cola lata 350 ml", 2);
  const blocked = await checkOut(pending.reservationId);
  assert.equal(blocked.status, 409);
  const blockedBody = await blocked.json() as { details: { code: string; consumptionsTotal: number } };
  assert.deepEqual(blockedBody.details, { code: "CONSUMPTIONS_SIGNATURE_REQUIRED", consumptionsTotal: 14 });
  assert.equal((await pool.query<{ status: string }>("SELECT status FROM reservations WHERE id = $1", [pending.reservationId])).rows[0].status, "EmAndamento");
  assert.equal((await checkOut(pending.reservationId, { consumptionsSignatureWaiver: { reason: "x" } })).status, 400, "motivo curto");

  // Não assinou: conclui com o motivo no histórico e no PDF; o link pendente cai.
  const link = await requestLink(pending.reservationId);
  const waived = await checkOut(pending.reservationId, { consumptionsSignatureWaiver: { reason: "hóspede saiu antes da recepção abrir" } });
  assert.equal(waived.status, 200);
  const waivedBody = await waived.json() as { status: string; statementDelivery: { status: string; reason: string } };
  assert.equal(waivedBody.status, "Concluída");
  // O cliente do teste não tem telefone (e o WhatsApp pode estar desligado): o envio é pulado e o check-out segue.
  assert.equal(waivedBody.statementDelivery.status, "skipped", "envio que não sai não trava o check-out");
  assert.equal((await view(link)).status, 410);
  const term = await statementTermFor(pending.reservationId);
  assert.deepEqual(term.kind === "declined" ? term.reason : null, "hóspede saiu antes da recepção abrir");
  const events = (await pool.query<{ action: string; reason: string | null }>(
    "SELECT action, reason FROM reservation_events WHERE reservation_id = $1 ORDER BY created_at", [pending.reservationId]
  )).rows;
  assert.ok(events.some((event) => event.action === "consumptions_signature_declined" && event.reason === "hóspede saiu antes da recepção abrir"));
  assert.ok(events.some((event) => event.action === "statement_whatsapp_failed"));

  // Assinado: conclui sem motivo. Consumo depois da assinatura volta a pedir o termo.
  const signedStay = await reservationFixture("EmAndamento");
  await launch(signedStay.reservationId, "Coca-Cola 600 ml", 1);
  assert.equal((await sign(await requestLink(signedStay.reservationId))).status, 200);
  await launch(signedStay.reservationId, "Água mineral 500 ml", 1);
  assert.equal((await checkOut(signedStay.reservationId)).status, 409, "assinatura não vale para o consumo novo");
  assert.equal((await sign(await requestLink(signedStay.reservationId))).status, 200);
  const done = await checkOut(signedStay.reservationId);
  assert.equal(done.status, 200);
  assert.equal((await statementTermFor(signedStay.reservationId)).kind, "signed");

  // Sem consumo: como antes.
  const plain = await reservationFixture("EmAndamento");
  assert.equal((await checkOut(plain.reservationId)).status, 200);
});
