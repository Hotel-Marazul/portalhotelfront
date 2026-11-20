// Conferência no navegador contra um backend e um banco DESCARTÁVEIS (nunca o de produção).
// Pré-requisitos, no backend: banco portal_hotel_e2e e
//   DB_NAME=portal_hotel_e2e PORT=5099 CORS_ORIGINS=http://localhost:3399 WHATSAPP_ENABLED=false \
//   BOOTSTRAP_ADMIN_NAME="Dono E2E" BOOTSTRAP_ADMIN_EMAIL=dono@e2e.test BOOTSTRAP_ADMIN_PASSWORD=senha-dono-e2e-123 npx tsx src/server.ts
// No frontend: NEXT_PUBLIC_API_URL=http://localhost:5099 npx next dev -p 3399
// Uso: node tests/browser/financeiro.mjs <pasta-para-capturas> <DB_USER> (cria a reserva paga pelo psql do container marazul-db).
// Cada rodada cria a própria temporada, então dá para repetir sem recriar o banco.
const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const FRONT = "http://localhost:3399", API = "http://localhost:5099/api";
const [shots, dbUser] = process.argv.slice(2);
const stamp = Date.now();
const H = (cookie) => ({ "Content-Type": "application/json", Origin: FRONT, ...(cookie ? { Cookie: cookie } : {}) });
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const today = new Date();
const plusDays = (days) => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));

async function apiLogin(email, password) {
  const response = await fetch(`${API}/User/login`, { method: "POST", headers: H(), body: JSON.stringify({ email, password }) });
  assert.equal(response.status, 200, `login ${email}`);
  return response.headers.get("set-cookie").split(";")[0];
}
const owner = await apiLogin("dono@e2e.test", "senha-dono-e2e-123");

// Uma temporada própria desta rodada, num ano distante, para o roteiro poder rodar de novo.
const seasonYear = 2100 + (stamp % 800);
const seasonName = `Temporada E2E ${stamp}`;
const created = await fetch(`${API}/seasons`, { method: "POST", headers: H(owner), body: JSON.stringify({ name: seasonName, startsOn: `${seasonYear}-01-01`, endsOn: `${seasonYear}-04-01` }) });
assert.equal(created.status, 201, "temporada");
const season = await created.json();

// Uma reserva da temporada com R$ 10.000,00 pagos (de um total de 12.000).
execFileSync("docker", ["exec", "-i", "marazul-db", "psql", "-U", dbUser, "-d", "portal_hotel_e2e", "-v", "ON_ERROR_STOP=1", "-c", `
  WITH c AS (INSERT INTO categories (id, name, price, single_price, couple_price) VALUES (gen_random_uuid(), 'E2E ${stamp}', 100, 100, 100) RETURNING id),
       r AS (INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) SELECT gen_random_uuid(), ${stamp % 100000000}, 'Teste', 2, 100, 'Disponível', id FROM c RETURNING id),
       cl AS (INSERT INTO clients (id, full_name, cpf, email, fone) VALUES (gen_random_uuid(), 'Hóspede E2E', '${String(stamp).slice(-11)}', 'e2e-${stamp}@example.test', '00000000000') RETURNING id),
       res AS (INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
               SELECT gen_random_uuid(), r.id, cl.id, '${seasonYear}-01-10T17:00:00Z', '${seasonYear}-01-12T15:00:00Z', 'Confirmada', 12000 FROM r, cl RETURNING id)
  INSERT INTO reservation_payments (id, reservation_id, stage, method, amount, note, idempotency_key, entry_type)
  SELECT gen_random_uuid(), id, 'Confirmacao', 'Pix', 10000, '', gen_random_uuid(), 'payment' FROM res;`]);

// Gerente pronto para entrar (senha provisória já trocada).
const managerEmail = `gerente-${stamp}@e2e.test`;
assert.equal((await fetch(`${API}/users`, { method: "POST", headers: H(owner), body: JSON.stringify({ name: "Gerente E2E", email: managerEmail, role: "admin", password: "provisoria-e2e-1" }) })).status, 201);
const managerCookie = await apiLogin(managerEmail, "provisoria-e2e-1");
assert.equal((await fetch(`${API}/account/password`, { method: "POST", headers: H(managerCookie), body: JSON.stringify({ currentPassword: "provisoria-e2e-1", newPassword: "definitiva-e2e-1" }) })).status, 200);

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] });
async function signedPage(email, password, viewport = { width: 1440, height: 900 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.errors = []; page.on("pageerror", (error) => page.errors.push(error.message));
  await page.goto(`${FRONT}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000 });
  return page;
}
const kpi = (page, label) => page.locator("dl div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");

const admin = await signedPage("dono@e2e.test", "senha-dono-e2e-123");
await admin.getByRole("link", { name: "Financeiro" }).click();
await admin.waitForURL("**/financeiro");
await admin.getByRole("heading", { name: "Financeiro" }).waitFor();
await admin.getByRole("combobox", { name: "Temporada" }).selectOption(season.id);
await kpi(admin, "Recebido das reservas").getByText(/10\.000,00/).waitFor();
await kpi(admin, "A receber").getByText(/2\.000,00/).waitFor();

async function newExpense({ supplier, category, amount, dueDate, paidOn }) {
  await admin.getByRole("button", { name: "Nova despesa" }).click();
  const sheet = admin.getByRole("dialog");
  await sheet.getByLabel("Fornecedor").fill(supplier);
  await sheet.getByLabel("Categoria").selectOption(category);
  await sheet.getByLabel("Total").fill(amount);
  await sheet.getByLabel("Vencimento").fill(dueDate);
  if (paidOn) await sheet.getByLabel("Pago em").fill(paidOn);
  await sheet.getByRole("button", { name: "Lançar despesa" }).click();
  await admin.getByRole("table", { name: "Despesas da temporada" }).getByText(supplier, { exact: true }).waitFor();
}

// Validação na tela antes de ir ao servidor.
await admin.getByRole("button", { name: "Nova despesa" }).click();
await admin.getByRole("button", { name: "Lançar despesa" }).click();
await admin.getByText("Informe o fornecedor.").waitFor();
await admin.keyboard.press("Escape");

await newExpense({ supplier: "Mercado Central", category: "food_beverage", amount: "2.000,00", dueDate: plusDays(-3), paidOn: plusDays(-3) });
await newExpense({ supplier: "Lavanderia Sol", category: "cleaning_laundry", amount: "1.500,00", dueDate: plusDays(5) });
await newExpense({ supplier: "Encanador Zé", category: "maintenance", amount: "400,00", dueDate: plusDays(-2) });
await newExpense({ supplier: "Lançada errada", category: "other", amount: "999,00", dueDate: plusDays(10) });

const row = (supplier) => admin.getByRole("row").filter({ hasText: supplier });
await row("Encanador Zé").getByText("Vencida").waitFor();
await row("Lavanderia Sol").getByText("A pagar").waitFor();

// Pagar a lavanderia.
await row("Lavanderia Sol").getByRole("button", { name: "Marcar como paga a despesa de Lavanderia Sol" }).click();
await admin.getByRole("dialog").getByRole("button", { name: "Marcar como paga" }).click();
await row("Lavanderia Sol").getByText("Paga", { exact: true }).waitFor();

// Anular a errada.
await row("Lançada errada").getByRole("button", { name: "Anular a despesa de Lançada errada" }).click();
await admin.getByRole("dialog").getByRole("button", { name: "Anular" }).click();
await admin.getByText("Diga por que está anulando.").waitFor();
await admin.getByRole("dialog").getByLabel("Motivo").fill("Lançada em duplicidade");
await admin.getByRole("dialog").getByRole("button", { name: "Anular" }).click();
await row("Lançada errada").getByText("Anulada").waitFor();

await kpi(admin, "Despesas pagas").getByText(/3\.500,00/).waitFor();
await kpi(admin, "Saldo").getByText(/6\.500,00/).waitFor();
await kpi(admin, "Vencidas · 1 boleto").getByText(/400,00/).waitFor();
await admin.getByRole("region", { name: "Próximos vencimentos" }).getByText("Encanador Zé").waitFor();
const categories = await admin.getByRole("region", { name: "Despesas por categoria" }).innerText();
assert.ok(!categories.includes("Outros"), "a anulada não entra nas categorias");

await admin.getByRole("radio", { name: "Anuladas" }).click();
await admin.getByText("Lançada em duplicidade").waitFor();
await admin.getByRole("radio", { name: "Todas" }).click();
await admin.getByRole("table", { name: "Despesas da temporada" }).getByText("Mercado Central").waitFor();

assert.deepEqual(await admin.evaluate(() => {
  const main = document.querySelector("#main-content > div");
  return { doc: document.documentElement.scrollHeight <= window.innerHeight, panel: main.scrollHeight <= main.clientHeight };
}), { doc: true, panel: true }, "1440×900 sem rolar a página");
await admin.screenshot({ path: `${shots}/financeiro-1440.png` });

// Histórico mostra a anulação.
await admin.goto(`${FRONT}/usuarios`);
await admin.getByRole("tab", { name: "Histórico" }).click();
await admin.getByLabel("Tipo").selectOption("expense_voided");
await admin.getByRole("cell", { name: /Lançada errada .*Lançada em duplicidade/ }).first().waitFor();

// Gerente não vê nem abre.
const manager = await signedPage(managerEmail, "definitiva-e2e-1");
await manager.waitForURL("**/gestao");
assert.equal(await manager.getByRole("link", { name: "Financeiro" }).count(), 0);
await manager.goto(`${FRONT}/financeiro`);
await manager.waitForURL("**/gestao", { timeout: 60000 });

// Celular.
const phone = await signedPage("dono@e2e.test", "senha-dono-e2e-123", { width: 390, height: 844 });
await phone.goto(`${FRONT}/financeiro`);
await phone.getByRole("combobox", { name: "Temporada" }).selectOption(season.id);
await phone.getByRole("table", { name: "Despesas da temporada" }).getByText("Mercado Central").waitFor();
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "sem rolagem horizontal");
await phone.getByRole("radio", { name: "Anuladas" }).scrollIntoViewIfNeeded();
assert.ok(await phone.getByRole("radio", { name: "Anuladas" }).isVisible(), "o último filtro alcança no celular");
await phone.screenshot({ path: `${shots}/financeiro-celular.png`, fullPage: true });

assert.deepEqual([...admin.errors, ...manager.errors, ...phone.errors], []);
await browser.close();
console.log("e2e financeiro OK");
