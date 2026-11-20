// Conferência no navegador contra um backend e um banco DESCARTÁVEIS (nunca o de produção).
// Pré-requisitos, no backend: banco portal_hotel_e2e e
//   DB_NAME=portal_hotel_e2e PORT=5099 CORS_ORIGINS=http://localhost:3399 WHATSAPP_ENABLED=false \
//   BOOTSTRAP_ADMIN_NAME="Dono E2E" BOOTSTRAP_ADMIN_EMAIL=dono@e2e.test BOOTSTRAP_ADMIN_PASSWORD=senha-dono-e2e-123 npx tsx src/server.ts
// No frontend: NEXT_PUBLIC_API_URL=http://localhost:5099, servido na porta 3399.
// Uso: node tests/browser/consumos.mjs <pasta-para-capturas> <DB_USER> (cria a reserva hospedada pelo psql do container marazul-db).
const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const FRONT = "http://localhost:3399", API = "http://localhost:5099/api";
const [shots, dbUser] = process.argv.slice(2);
const stamp = Date.now();
const H = (cookie) => ({ "Content-Type": "application/json", Origin: FRONT, ...(cookie ? { Cookie: cookie } : {}) });

async function apiLogin(email, password) {
  const response = await fetch(`${API}/User/login`, { method: "POST", headers: H(), body: JSON.stringify({ email, password }) });
  assert.equal(response.status, 200, `login ${email}`);
  return response.headers.get("set-cookie").split(";")[0];
}
const owner = await apiLogin("dono@e2e.test", "senha-dono-e2e-123");
async function ready(role, name) {
  const email = `${role}-${stamp}@e2e.test`;
  assert.equal((await fetch(`${API}/users`, { method: "POST", headers: H(owner), body: JSON.stringify({ name, email, role, password: "provisoria-e2e-1" }) })).status, 201);
  const cookie = await apiLogin(email, "provisoria-e2e-1");
  assert.equal((await fetch(`${API}/account/password`, { method: "POST", headers: H(cookie), body: JSON.stringify({ currentPassword: "provisoria-e2e-1", newPassword: "definitiva-e2e-1" }) })).status, 200);
  return { email, password: "definitiva-e2e-1" };
}
const desk = await ready("receptionist", "Recepção E2E");
const manager = await ready("admin", "Gerente E2E");

// Hóspede em casa: diárias de R$ 500,00, já pagas.
const guestName = `Hóspede Consumo ${String(stamp).slice(-5)}`;
const reservationId = execFileSync("docker", ["exec", "-i", "marazul-db", "psql", "-U", dbUser, "-d", "portal_hotel_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", `
  WITH c AS (INSERT INTO categories (id, name, price, single_price, couple_price) VALUES (gen_random_uuid(), 'E2E ${stamp}', 100, 100, 100) RETURNING id),
       r AS (INSERT INTO rooms (id, number, type, capacity, daily_price, status, category_id) SELECT gen_random_uuid(), ${stamp % 100000}, 'Teste', 2, 100, 'Ocupado', id FROM c RETURNING id),
       cl AS (INSERT INTO clients (id, full_name, cpf, email, fone) VALUES (gen_random_uuid(), '${guestName}', '${String(stamp).slice(-11)}', 'consumo-${stamp}@example.test', '00000000000') RETURNING id),
       res AS (INSERT INTO reservations (id, room_id, client_id, check_in_date, check_out_date, status, total_price)
               SELECT gen_random_uuid(), r.id, cl.id, now() - interval '1 day', now() + interval '2 days', 'EmAndamento', 500 FROM r, cl RETURNING id),
       pay AS (INSERT INTO reservation_payments (id, reservation_id, stage, method, amount, note, idempotency_key, entry_type)
               SELECT gen_random_uuid(), id, 'CheckIn', 'Pix', 500, '', gen_random_uuid(), 'payment' FROM res)
  SELECT id FROM res;`]).toString().trim().split("\n")[0];
assert.match(reservationId, /^[0-9a-f-]{36}$/);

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
const dialog = (page) => page.getByRole("dialog").last();
// O preço na opção vem com espaço não separável ("R$ 7,00"): escolhe pelo nome do item.
async function chooseItem(page, name) {
  const select = dialog(page).getByLabel("Item");
  const option = select.locator("option", { hasText: name });
  await option.waitFor({ state: "attached" });
  await select.selectOption(await option.getAttribute("value"));
}

// Recepção lança pelo Hoje.
const reception = await signedPage(desk.email, desk.password);
await reception.waitForURL("**/dashboard");
await reception.getByRole("tab", { name: /Hospedados/ }).click();
await reception.getByRole("button", { name: `Lançar consumo de ${guestName}` }).click();
await chooseItem(reception, "Coca-Cola lata 350 ml");
await dialog(reception).getByRole("button", { name: "Mais um" }).click();
await dialog(reception).getByText(/R\$\s?14,00/).waitFor();
await dialog(reception).getByRole("button", { name: "Lançar" }).click();
await reception.getByText("2 × Coca-Cola lata 350 ml lançado.").waitFor();
assert.equal(await reception.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), true, "Hoje sem rolar a página");
await reception.screenshot({ path: `${shots}/consumo-hoje.png` });

// Na reserva: aba Consumos, saldo na coluna Conta, lançar água e cancelar.
await reception.goto(`${FRONT}/reservas?reserva=${reservationId}`);
const drawer = reception.getByRole("dialog");
await drawer.getByRole("tab", { name: "Consumos" }).click();
await drawer.getByText("Coca-Cola lata 350 ml").waitFor();
await drawer.getByText(/Total\s*R\$\s?14,00/).waitFor();
// Em 1440 a Conta fica sempre visível na coluna da direita.
const conta = drawer.getByRole("complementary", { name: "Conta" });
await conta.locator("dt", { hasText: "Consumos" }).waitFor();
const saldo = conta.locator("dl div").filter({ has: reception.getByText("Saldo", { exact: true }) });
await saldo.getByText(/14,00/).waitFor();

await drawer.getByRole("tab", { name: "Consumos" }).click();
await drawer.getByRole("button", { name: "Lançar consumo" }).click();
await chooseItem(reception, "Água mineral 500 ml");
await dialog(reception).getByRole("button", { name: "Lançar" }).click();
await drawer.getByText(/Total\s*R\$\s?19,00/).waitFor();
await drawer.getByRole("button", { name: "Cancelar 1 × Água mineral 500 ml" }).click();
await dialog(reception).getByRole("button", { name: "Cancelar lançamento" }).click();
await dialog(reception).getByText("Diga por que está cancelando.").waitFor();
await dialog(reception).getByLabel("Motivo").fill("lançado no quarto errado");
await dialog(reception).getByRole("button", { name: "Cancelar lançamento" }).click();
await drawer.getByText(/Cancelado por Recepção E2E: lançado no quarto errado/).waitFor();
await drawer.getByText(/Total\s*R\$\s?14,00/).waitFor();
await reception.screenshot({ path: `${shots}/consumo-reserva.png` });

// Recepção não vê os itens em Tarifas.
await reception.goto(`${FRONT}/categoria`);
await reception.getByRole("heading", { name: "Categorias e tarifas" }).waitFor();
assert.equal(await reception.getByRole("button", { name: "Itens de consumo" }).count(), 0);

// Gerente muda o preço da água.
const managerPage = await signedPage(manager.email, manager.password);
await managerPage.goto(`${FRONT}/categoria`);
await managerPage.getByRole("button", { name: "Itens de consumo" }).click();
const sheet = managerPage.getByRole("dialog");
await sheet.getByRole("button", { name: "Editar Água mineral 500 ml" }).click();
await sheet.getByLabel("Preço").fill("6,00");
await sheet.getByRole("button", { name: "Salvar" }).click();
await sheet.getByText(/R\$\s?6,00/).waitFor();
await sheet.getByLabel("Preço").fill("5,00");
await sheet.getByRole("button", { name: "Editar Água mineral 500 ml" }).click();
await sheet.getByLabel("Preço").fill("5,00");
await sheet.getByRole("button", { name: "Salvar" }).click();
await sheet.getByText(/R\$\s?5,00/).first().waitFor();
assert.equal(await managerPage.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), true, "Tarifas sem rolar a página");
await managerPage.screenshot({ path: `${shots}/consumo-itens.png` });

// Celular: o botão Consumo alcança no Hoje sem rolagem horizontal da página.
const phone = await signedPage(desk.email, desk.password, { width: 390, height: 844 });
await phone.getByRole("tab", { name: /Hospedados/ }).click();
const phoneButton = phone.getByRole("button", { name: `Lançar consumo de ${guestName}` });
await phoneButton.scrollIntoViewIfNeeded();
assert.ok(await phoneButton.isVisible());
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "sem rolagem horizontal");
await phone.screenshot({ path: `${shots}/consumo-celular.png` });

assert.deepEqual([...reception.errors, ...managerPage.errors, ...phone.errors], []);
await browser.close();
console.log("e2e consumos OK");
