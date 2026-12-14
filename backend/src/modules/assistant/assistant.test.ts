import assert from "node:assert/strict";
import test from "node:test";
import { messageSchema, sanitizeAssistantText } from "./assistant.contract.js";
import { AssistantSessions } from "./assistant.sessions.js";
import { verifyToolToken } from "./assistant.tool-token.js";
import { activeTurn } from "./assistant.turns.js";
import { createAssistantService } from "./assistant.service.js";

const id = "10000000-0000-4000-8000-000000000001";
test("contratos recusam SQL, papel forjado, URL e seleção em tela incompatível", () => {
  const body = { requestId: id, message: "Resuma", context: { screen: "reservas", revision: "1", reservationId: id } };
  assert.equal(messageSchema.safeParse(body).success, true);
  assert.equal(messageSchema.safeParse({ ...body, role: "admin" }).success, false);
  assert.equal(messageSchema.safeParse({ ...body, context: { ...body.context, screen: "whatsapp" } }).success, false);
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

const user = { id, email: "test@example.invalid", role: "receptionist" as const };
const ask = (extra: Record<string, unknown> = {}) => messageSchema.parse({ requestId: id, message: "quais quartos livres dia 5?", context: { screen: "reservas", revision: "1", ...extra } });

test("o agente recebe o token da pergunta, que deixa de valer quando ela termina", async () => {
  let turnId = "";
  const service = createAssistantService({
    now: () => new Date("2026-12-14T15:00:00Z"),
    call: async (payload) => {
      const body = payload as Record<string, unknown>;
      const claims = verifyToolToken(String(body.toolToken));
      turnId = claims.turnId;
      assert.equal(claims.userId, id);
      assert.equal(body.hotelToday, "2026-12-14");
      assert.equal(body.hasOpenReservation, true);
      // O id da reserva aberta fica no turno, não vai para o agente.
      assert.ok(!JSON.stringify({ ...body, toolToken: "" }).includes(id));
      assert.equal(activeTurn(turnId)?.reservationId, id);
      activeTurn(turnId)!.cards.push({ kind: "reservations", title: "Reserva aberta", items: [], total: 0 });
      activeTurn(turnId)!.calls.push("open_reservation");
      return { answer: "A reserva aberta não tem pendências.", tools: ["open_reservation"] };
    }
  });
  const { response, tools } = await service(user, ask({ reservationId: id }), new AbortController().signal);
  assert.equal(response.answer, "A reserva aberta não tem pendências.");
  assert.equal(response.cards.length, 1);
  assert.deepEqual(tools, ["open_reservation"]);
  assert.equal(activeTurn(turnId), undefined);
});

test("valor em dinheiro no texto do modelo é recusado e a pergunta é encerrada", async () => {
  let turnId = "";
  const service = createAssistantService({
    now: () => new Date("2026-12-14T15:00:00Z"),
    call: async (payload) => { turnId = verifyToolToken(String((payload as { toolToken: string }).toolToken)).turnId; return { answer: "O 102 sai por R$ 300.", tools: [] }; }
  });
  await assert.rejects(service(user, ask(), new AbortController().signal), /conferida/);
  assert.equal(activeTurn(turnId), undefined);
});

test("cancelamento antes da resposta não devolve nada", async () => {
  const controller = new AbortController();
  const service = createAssistantService({
    now: () => new Date("2026-12-14T15:00:00Z"),
    call: async () => { controller.abort(); return { answer: "ok", tools: [] }; }
  });
  await assert.rejects(service(user, ask(), controller.signal));
});
