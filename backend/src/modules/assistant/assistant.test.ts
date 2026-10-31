import assert from "node:assert/strict";
import test from "node:test";
import { messageSchema, planSchema, sanitizeAssistantText } from "./assistant.contract.js";
import { AssistantSessions } from "./assistant.sessions.js";
import { assistantFilters, reservationFact } from "./assistant.reads.js";
import { createAssistantService } from "./assistant.service.js";

const id = "10000000-0000-4000-8000-000000000001";
test("contratos recusam SQL, papel forjado, URL e seleção em tela incompatível", () => {
  const body = { requestId: id, message: "Resuma", context: { screen: "reservas", revision: "1", reservationId: id } };
  assert.equal(messageSchema.safeParse(body).success, true);
  assert.equal(messageSchema.safeParse({ ...body, role: "admin" }).success, false);
  assert.equal(messageSchema.safeParse({ ...body, context: { ...body.context, screen: "whatsapp" } }).success, false);
  assert.equal(planSchema.safeParse({ operation: "execute_sql", sql: "SELECT 1" }).success, false);
  assert.equal(planSchema.safeParse({ operation: "reservation_detail", url: "https://example.invalid" }).success, false);
});

test("sessão tem dono, expira e nunca carrega história de outra seleção", () => {
  let now = 0;
  const store = new AssistantSessions(() => now);
  const session = store.acquire("a", "admin", undefined, "reservaA", "2026-10-31");
  session.history.push({ role: "user", text: "conteúdo privado" }); session.busy = false;
  assert.throws(() => store.acquire("b", "admin", session.id, "reservaA", "2026-10-31"), /não está disponível/);
  const next = store.acquire("a", "admin", session.id, "reservaB", "2026-10-31");
  assert.deepEqual(next.history, []);
  assert.throws(() => store.acquire("a", "admin", session.id, "reservaB", "2026-10-31"), /Aguarde/);
  next.busy = false; now = 1_800_001;
  assert.throws(() => store.acquire("a", "admin", session.id, "reservaB", "2026-10-31"), /expirou/);
});

test("limite diário é compartilhado entre conversas do usuário e preserva outro usuário", () => {
  const store = new AssistantSessions(() => 0, 1);
  const first = store.acquire("a", "receptionist", undefined, "tela", "2026-10-31"); first.busy = false;
  assert.throws(() => store.acquire("a", "receptionist", first.id, "tela", "2026-10-31"), /Limite/);
  assert.ok(store.acquire("b", "receptionist", undefined, "tela", "2026-10-31"));
});

test("redação remove documentos, contatos e credenciais sem alterar datas", () => {
  const safe = sanitizeAssistantText("123.456.789-01 a@b.invalid token=segredo 31/12/2026 até 05/01/2027");
  assert.ok(!safe.includes("123.456")); assert.ok(!safe.includes("a@")); assert.ok(!safe.includes("segredo"));
  assert.ok(safe.includes("31/12/2026 até 05/01/2027"));
});

test("amanhã usa o calendário do hotel, preserva filtros e intersecta status", () => {
  const ctx = messageSchema.parse({ requestId: id, message: "amanhã", context: { screen: "reservas", revision: "1",
    filters: { status: ["Pendente"], search: "Ana", checkInFrom: "2026-10-01" } } }).context;
  const plan = planSchema.parse({ operation: "reservation_list", period: "tomorrow", status: ["Pendente", "Confirmada"] });
  assert.deepEqual(assistantFilters(ctx, plan, "2026-12-31"), { status: ["Pendente"], search: "Ana", checkInFrom: "2027-01-01", checkInTo: "2027-01-01" });
  assert.equal(assistantFilters(ctx, { ...plan, status: ["Cancelada"] }, "2026-12-31").status?.length, 0);
});

test("fatos têm allowlist: não incluem cadastro, pagamentos ou valores", () => {
  const fact = reservationFact({ id, status: "Pendente", checkInDate: "2026-12-31T17:00:00Z", checkOutDate: "2027-01-05T15:00:00Z",
    room: undefined, guests: [], detailsPending: true }, "r1");
  assert.deepEqual(Object.keys(fact).sort(), ["checkIn", "checkOut", "detailsPending", "guests", "key", "room", "status"]);
  assert.equal(fact.checkIn, "2026-12-31");
});

test("cancelamento após planejamento impede a consulta operacional", async () => {
  const controller = new AbortController(); let reads = 0;
  const service = createAssistantService({
    now: () => new Date("2026-10-31T15:00:00Z"),
    call: async () => { controller.abort(); return { operation: "reservation_list" }; },
    read: async () => { reads += 1; return { reservations: [], policies: [], sources: [], filters: {}, total: 0, truncated: false }; }
  });
  await assert.rejects(service({ id, email: "test@example.invalid", role: "receptionist" },
    messageSchema.parse({ requestId: id, message: "liste", context: { screen: "reservas", revision: "1" } }), controller.signal));
  assert.equal(reads, 0);
});

test("fonte inventada pelo modelo é recusada e IDs não entram no planejador", async () => {
  const service = createAssistantService({
    now: () => new Date("2026-10-31T15:00:00Z"),
    call: async (path, payload) => {
      assert.ok(!JSON.stringify(payload).includes(id));
      return path === "plan" ? { operation: "help" } : { answer: "Não consultei registros.", sourceKeys: ["inventada"] };
    },
    read: async () => ({ reservations: [], policies: [], sources: [], filters: {}, total: 0, truncated: false })
  });
  await assert.rejects(service({ id, email: "test@example.invalid", role: "admin" },
    messageSchema.parse({ requestId: id, message: "resuma", context: { screen: "reservas", revision: "1", reservationId: id } }), new AbortController().signal), /conferida/);
});
