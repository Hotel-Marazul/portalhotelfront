import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { createApp } from "../../src/app.js";
import { pool } from "../../src/db/client.js";
import { INITIAL_CHECK_IN_RULES } from "../../src/db/hotel-settings-schema.js";
import { initializeDatabase } from "../../src/db/init.js";
import { loadCheckInFormForPdf } from "../../src/modules/check-in-form/check-in-form.service.js";
import { signAccessToken } from "../../src/utils/jwt.js";

type Role = "admin" | "receptionist";
let server: Server;
let base: string;
const users: Record<Role, { id: string; token: string }> = {} as never;

test.before(async () => {
  await initializeDatabase();
  for (const role of ["admin", "receptionist"] as Role[]) {
    const id = randomUUID();
    const email = `ficha-${role}-${id}@example.test`;
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, 'test-only', $4)", [id, `Ficha ${role}`, email, role]);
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

let roomNumber = 7500;
const MINOR_CPF = "98765432100";
const ADULT_DOCUMENT = "RG-5550001";

/**
 * Reserva com o titular completo (CEP, endereço, veículo), um acompanhante adulto com RG
 * e uma menor com CPF e vínculo. "today" já está no dia da entrada.
 */
async function reservationFixture(input: { status?: string; arrival?: "today" | "tomorrow" } = {}) {
  const categoryId = randomUUID(), roomId = randomUUID(), clientId = randomUUID(), reservationId = randomUUID();
  await pool.query("INSERT INTO categories (id, name, price, single_price, couple_price) VALUES ($1, $2, 100, 100, 100)", [categoryId, `Luxo ${categoryId.slice(0, 6)}`]);
  await pool.query("INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) VALUES ($1, $2, 'Teste', 3, 100, 'Disponível', $3)",
    [roomId, roomNumber++, categoryId]);
  await pool.query(
    `INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164, address, neighborhood, city, state, cep, profession, automovel, placa)
     VALUES ($1, 'Mariana Exemplo Souza', $2, $3, '(51) 99999-0000', NULL, 'Rua das Gaivotas, 10', 'Curumim', 'Capão da Canoa', 'RS',
             '95555000', 'Professora', 'Gol', 'ABC1D23')`,
    [clientId, String(10000000000 + Math.floor(Math.random() * 8e10)), `ficha-${clientId}@example.test`]
  );
  const checkIn = input.arrival === "tomorrow" ? "now() + interval '1 day'" : "now() - interval '1 hour'";
  await pool.query(
    `INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
     VALUES ($1, $2, $3, ${checkIn}, now() + interval '3 day', $4, 900)`,
    [reservationId, roomId, clientId, input.status ?? "Confirmada"]
  );
  const minorBirth = new Date();
  minorBirth.setFullYear(minorBirth.getFullYear() - 7);
  await pool.query(
    `INSERT INTO reservation_guests (id, reservation_id, name, age, birth_date, document, created_at)
     VALUES ($1, $2, 'Pedro Exemplo Souza', NULL, '1988-05-01', $3, now() - interval '1 minute')`,
    [randomUUID(), reservationId, ADULT_DOCUMENT]
  );
  await pool.query(
    `INSERT INTO reservation_guests (id, reservation_id, name, age, birth_date, cpf, guardian)
     VALUES ($1, $2, 'Lia Exemplo Souza', 7, $3, $4, 'child_of_holder')`,
    [randomUUID(), reservationId, minorBirth.toISOString().slice(0, 10), MINOR_CPF]
  );
  return { reservationId, clientId };
}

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
  const response = await api(`/reservations/${reservationId}/check-in-form/signature-requests`, "receptionist", "POST");
  assert.equal(response.status, 201, await response.clone().text());
  const body = await response.json() as { url: string; expiresAt: string; whatsapp: { status: string } };
  const token = /\/ficha\/([A-Za-z0-9_-]{43})$/.exec(body.url)?.[1];
  assert.ok(token, body.url);
  return token;
}

const view = (token: string) => api("/public/check-in-form/view", null, "POST", { token });
const sign = (token: string, signature = signaturePng()) => api("/public/check-in-form/sign", null, "POST", { token, signature });
const formState = async (reservationId: string) =>
  (await (await api(`/reservations/${reservationId}/check-in-form/signature`)).json() as { state: string }).state;

async function assertLinkInvalid(response: Response) {
  assert.equal(response.status, 410);
  const body = await response.json() as { message: string; details: unknown };
  assert.deepEqual(body, { message: "Este link não vale mais. Peça um novo link na recepção.", details: { code: "link_invalid" } }, "nenhum dado da ficha");
}

async function checkIn(reservationId: string, extra: Record<string, unknown> = {}) {
  const { version } = (await pool.query<{ version: number }>("SELECT version FROM reservations WHERE id = $1", [reservationId])).rows[0];
  return api(`/reservations/${reservationId}/transitions`, "receptionist", "POST", { targetStatus: "EmAndamento", version, ...extra });
}

const statusOf = async (reservationId: string) =>
  (await pool.query<{ status: string }>("SELECT status FROM reservations WHERE id = $1", [reservationId])).rows[0].status;

test("pedido e PDF: só no dia da entrada, com os dados do check-in completos", async () => {
  const tomorrow = await reservationFixture({ arrival: "tomorrow" });
  assert.equal((await api(`/reservations/${tomorrow.reservationId}/check-in-form/signature-requests`, "receptionist", "POST")).status, 409);
  assert.equal((await api(`/reservations/${tomorrow.reservationId}/check-in-form.pdf`)).status, 409);

  const noCep = await reservationFixture();
  await pool.query("UPDATE clients SET cep = '' WHERE id = $1", [noCep.clientId]);
  const refused = await api(`/reservations/${noCep.reservationId}/check-in-form/signature-requests`, "receptionist", "POST");
  assert.equal(refused.status, 409);
  const checkInRefused = await checkIn(noCep.reservationId);
  assert.equal(checkInRefused.status, 409);
  assert.equal(
    ((await refused.json()) as { message: string }).message,
    ((await checkInRefused.json()) as { message: string }).message,
    "a mesma mensagem do check-in"
  );

  const hosted = await reservationFixture({ status: "EmAndamento" });
  assert.equal((await api(`/reservations/${hosted.reservationId}/check-in-form.pdf`, "admin")).status, 200);
  const done = await reservationFixture({ status: "Concluída" });
  assert.equal((await api(`/reservations/${done.reservationId}/check-in-form/signature-requests`, "receptionist", "POST")).status, 409);

  const today = await reservationFixture();
  const pdf = await api(`/reservations/${today.reservationId}/check-in-form.pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("cache-control"), "no-store");
  assert.match(pdf.headers.get("content-disposition") ?? "", /attachment; filename="ficha-quarto-\d+-\d{4}-\d{2}-\d{2}\.pdf"/);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  assert.equal((await api(`/reservations/${randomUUID()}/check-in-form.pdf`)).status, 404);
  assert.equal((await api(`/reservations/${today.reservationId}/check-in-form.pdf`, null)).status, 401);
  assert.equal((await api(`/reservations/${today.reservationId}/check-in-form/signature-requests`, null, "POST")).status, 401);
});

test("assinatura: a página não mostra documento de acompanhante e assinar grava o retrato e o evento", async () => {
  const { reservationId } = await reservationFixture();
  assert.equal(await formState(reservationId), "none");
  const token = await requestLink(reservationId);
  assert.equal(await formState(reservationId), "pending");

  const page = await view(token);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("cache-control"), "no-store");
  const raw = await page.text();
  assert.ok(!raw.includes(MINOR_CPF) && !raw.includes("987.654.321-00"), "sem CPF do acompanhante");
  assert.ok(!raw.includes(ADULT_DOCUMENT), "sem documento do acompanhante");
  const { form } = JSON.parse(raw) as {
    form: { holder: { name: string; cpf: string; email: string; cep: string }; companions: Array<{ name: string; age: number; guardian: string | null }>;
      rules: string[]; dailyTotal: number; paidTotal: number; consent: string };
  };
  assert.match(form.holder.cpf, /^\d{3}\.\d{3}\.\d{3}-\d{2}$/, "CPF completo do titular");
  assert.equal(form.holder.cep, "95555000");
  assert.deepEqual(form.companions.map((companion) => [companion.name, companion.guardian]), [
    ["Pedro Exemplo Souza", null],
    ["Lia Exemplo Souza", "Filho(a) do titular"]
  ]);
  assert.equal(form.companions[1].age, 7);
  assert.deepEqual(form.rules, INITIAL_CHECK_IN_RULES);
  assert.equal(form.dailyTotal, 900);
  assert.match(form.consent, /Lei Geral de Proteção de Dados/);

  const signed = await sign(token);
  assert.equal(signed.status, 200);
  assert.equal(await formState(reservationId), "signed");
  const row = (await pool.query<{ status: string; content: { rules: string[]; holder: { name: string } }; content_hash: string; signer_user_agent: string | null; token_hash: string | null }>(
    "SELECT status, content, content_hash, signer_user_agent, token_hash FROM check_in_form_signatures WHERE reservation_id = $1 AND status = 'signed'",
    [reservationId]
  )).rows[0];
  assert.equal(row.content.holder.name, "Mariana Exemplo Souza");
  assert.deepEqual(row.content.rules, INITIAL_CHECK_IN_RULES);
  assert.match(row.content_hash, /^[0-9a-f]{64}$/);
  assert.equal(row.token_hash, null);
  const events = (await pool.query<{ action: string; actor_type: string }>(
    "SELECT action, actor_type FROM reservation_events WHERE reservation_id = $1 AND action LIKE 'check_in_form_%' AND action NOT LIKE '%whatsapp%' ORDER BY created_at",
    [reservationId]
  )).rows;
  assert.deepEqual(events.map((event) => event.action), ["check_in_form_signature_requested", "check_in_form_signed"]);
  assert.equal(events[1].actor_type, "system");

  // Link usado, ou inventado: a mesma resposta, sem dado nenhum.
  await assertLinkInvalid(await view(token));
  await assertLinkInvalid(await sign(token));
  await assertLinkInvalid(await view("A".repeat(43)));
  assert.equal((await sign(token, "data:image/png;base64,AAAA")).status, 400);
});

test("link vencido, trocado, com CPF corrigido ou reserva fora de confirmada dá 410; pagamento não derruba", async () => {
  const { reservationId, clientId } = await reservationFixture();
  const first = await requestLink(reservationId);
  const second = await requestLink(reservationId);
  await assertLinkInvalid(await view(first));
  assert.equal((await view(second)).status, 200);

  await pool.query("UPDATE check_in_form_signatures SET expires_at = now() - interval '1 minute' WHERE reservation_id = $1 AND status = 'pending'", [reservationId]);
  await assertLinkInvalid(await view(second));

  const third = await requestLink(reservationId);
  await pool.query("INSERT INTO reservation_payments (id, reservation_id, stage, method, amount) VALUES ($1, $2, 'CheckIn', 'Pix', 300)", [randomUUID(), reservationId]);
  assert.equal((await view(third)).status, 200, "pagamento antes de assinar não muda a ficha");
  assert.equal((await sign(third)).status, 200);
  const paidAtSigning = (await loadCheckInFormForPdf(reservationId)).content.paidTotal;
  assert.equal(paidAtSigning, 300);
  await pool.query("INSERT INTO reservation_payments (id, reservation_id, stage, method, amount) VALUES ($1, $2, 'CheckIn', 'Pix', 200)", [randomUUID(), reservationId]);
  assert.equal(await formState(reservationId), "signed", "pagamento depois não derruba");
  assert.equal((await loadCheckInFormForPdf(reservationId)).content.paidTotal, 300, "o PDF mostra o pago na hora da assinatura");

  // Correção do CPF: a ficha volta a pedir assinatura, e o link em aberto deixa de valer.
  const fourth = await requestLink(reservationId);
  await pool.query("UPDATE clients SET cpf = $2 WHERE id = $1", [clientId, String(10000000000 + Math.floor(Math.random() * 8e10))]);
  assert.equal(await formState(reservationId), "stale");
  await assertLinkInvalid(await view(fourth));
  assert.equal((await loadCheckInFormForPdf(reservationId)).term.kind, "blank", "assinatura antiga não vale para os dados novos");

  const fifth = await requestLink(reservationId);
  await pool.query("UPDATE reservations SET status = 'Cancelada' WHERE id = $1", [reservationId]);
  await assertLinkInvalid(await view(fifth));
});

test("o PDF da ficha assinada mantém a regra apagada depois", async () => {
  const { reservationId } = await reservationFixture();
  assert.equal((await sign(await requestLink(reservationId))).status, 200);
  const withoutPets = INITIAL_CHECK_IN_RULES.filter((rule) => !/animais/.test(rule));
  try {
    assert.equal((await api("/hotel-rules", "admin", "PUT", { rules: withoutPets })).status, 200);
    const signed = await loadCheckInFormForPdf(reservationId);
    assert.equal(signed.term.kind, "signed");
    assert.ok(signed.content.rules.includes("Não aceitamos animais de estimação."));
    const pdf = await api(`/reservations/${reservationId}/check-in-form.pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");

    // Ficha ainda sem assinatura: as regras de agora, e o novo pedido também.
    const other = await reservationFixture();
    assert.deepEqual((await loadCheckInFormForPdf(other.reservationId)).content.rules, withoutPets);
    const page = await (await view(await requestLink(other.reservationId))).json() as { form: { rules: string[] } };
    assert.deepEqual(page.form.rules, withoutPets);
  } finally {
    await api("/hotel-rules", "admin", "PUT", { rules: INITIAL_CHECK_IN_RULES });
  }
});

test("check-in: sem ficha 409, motivo curto 400, não assinou conclui e aparece no PDF", async () => {
  const { reservationId } = await reservationFixture();
  const blocked = await checkIn(reservationId);
  assert.equal(blocked.status, 409);
  assert.equal(((await blocked.json()) as { details: { code: string } }).details.code, "CHECK_IN_FORM_REQUIRED");
  assert.equal(await statusOf(reservationId), "Confirmada");

  assert.equal((await checkIn(reservationId, { checkInFormWaiver: { reason: "ab" } })).status, 400);
  assert.equal(await statusOf(reservationId), "Confirmada");

  const waived = await checkIn(reservationId, { checkInFormWaiver: { reason: "hóspede preferiu não assinar" } });
  assert.equal(waived.status, 200, await waived.clone().text());
  assert.equal(await statusOf(reservationId), "EmAndamento");
  const pdf = await loadCheckInFormForPdf(reservationId);
  assert.deepEqual(pdf.term.kind === "declined" ? pdf.term.reason : null, "hóspede preferiu não assinar");
  const declined = (await pool.query<{ reason: string; actor_id: string }>(
    "SELECT reason, actor_id FROM reservation_events WHERE reservation_id = $1 AND action = 'check_in_form_declined'",
    [reservationId]
  )).rows;
  assert.deepEqual(declined, [{ reason: "hóspede preferiu não assinar", actor_id: users.receptionist.id }]);
  assert.equal((await api(`/reservations/${reservationId}/check-in-form.pdf`)).status, 200);
});

test("check-in: ficha assinada conclui e revoga o link pendente; CPF corrigido depois volta a exigir", async () => {
  const { reservationId } = await reservationFixture();
  assert.equal((await sign(await requestLink(reservationId))).status, 200);
  const pending = await requestLink(reservationId);
  const done = await checkIn(reservationId);
  assert.equal(done.status, 200, await done.clone().text());
  await assertLinkInvalid(await view(pending));
  assert.equal(
    (await pool.query("SELECT 1 FROM check_in_form_signatures WHERE reservation_id = $1 AND status = 'pending'", [reservationId])).rowCount,
    0
  );
  assert.equal((await loadCheckInFormForPdf(reservationId)).term.kind, "signed");

  const corrected = await reservationFixture();
  assert.equal((await sign(await requestLink(corrected.reservationId))).status, 200);
  await pool.query("UPDATE clients SET cpf = $2 WHERE id = $1", [corrected.clientId, String(10000000000 + Math.floor(Math.random() * 8e10))]);
  const refused = await checkIn(corrected.reservationId);
  assert.equal(refused.status, 409);
  assert.equal(((await refused.json()) as { details: { code: string } }).details.code, "CHECK_IN_FORM_REQUIRED");
});

test("hospedado: quem entrou sem ficha assina depois, e o check-out invalida o link", async () => {
  // Check-in feito antes da ficha existir: nenhum registro.
  const legacy = await reservationFixture({ status: "EmAndamento" });
  assert.equal((await loadCheckInFormForPdf(legacy.reservationId)).term.kind, "blank");
  assert.equal((await sign(await requestLink(legacy.reservationId))).status, 200);
  assert.equal(await formState(legacy.reservationId), "signed");
  assert.equal((await loadCheckInFormForPdf(legacy.reservationId)).term.kind, "signed");

  // "Não assinou" no check-in e assinatura depois: o PDF passa a mostrar a assinatura.
  const declined = await reservationFixture();
  assert.equal((await checkIn(declined.reservationId, { checkInFormWaiver: { reason: "vai assinar depois" } })).status, 200);
  assert.equal((await loadCheckInFormForPdf(declined.reservationId)).term.kind, "declined");
  assert.equal((await sign(await requestLink(declined.reservationId))).status, 200);
  assert.equal((await loadCheckInFormForPdf(declined.reservationId)).term.kind, "signed");

  // Link em aberto no check-out: deixa de valer, e a reserva concluída não pede mais.
  const leaving = await reservationFixture({ status: "EmAndamento" });
  const pending = await requestLink(leaving.reservationId);
  const { version } = (await pool.query<{ version: number }>("SELECT version FROM reservations WHERE id = $1", [leaving.reservationId])).rows[0];
  const checkout = await api(`/reservations/${leaving.reservationId}/transitions`, "receptionist", "POST", { targetStatus: "Concluída", version });
  assert.equal(checkout.status, 200, await checkout.clone().text());
  await assertLinkInvalid(await view(pending));
  assert.equal(await formState(leaving.reservationId), "none");
  assert.equal((await api(`/reservations/${leaving.reservationId}/check-in-form/signature-requests`, "receptionist", "POST")).status, 409);
});
