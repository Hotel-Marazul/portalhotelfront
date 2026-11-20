// Conferência no navegador contra um backend e um banco DESCARTÁVEIS (nunca o de produção).
// Pré-requisitos, no backend: banco portal_hotel_e2e vazio e
//   DB_NAME=portal_hotel_e2e PORT=5099 CORS_ORIGINS=http://localhost:3399 WHATSAPP_ENABLED=false \
//   BOOTSTRAP_ADMIN_NAME="Dono E2E" BOOTSTRAP_ADMIN_EMAIL=dono@e2e.test BOOTSTRAP_ADMIN_PASSWORD=senha-dono-e2e-123 npx tsx src/server.ts
// No frontend: NEXT_PUBLIC_API_URL=http://localhost:5099 npx next dev -p 3399
// Uso: node tests/browser/<arquivo> <pasta-para-capturas>
const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
const FRONT = "http://localhost:3399", API = "http://localhost:5099/api";
const shots = process.argv[2];

async function apiLogin(email, password) {
  const r = await fetch(`${API}/User/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: FRONT }, body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 200, `login ${email}`);
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await apiLogin("dono@e2e.test", "senha-dono-e2e-123");
const email = `recepcao-${Date.now()}@e2e.test`;
const created = await fetch(`${API}/users`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner, Origin: FRONT }, body: JSON.stringify({ name: "Carla Recepção", email, role: "receptionist", password: "provisoria-e2e-1" }) });
assert.equal(created.status, 201);

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${FRONT}/login`);
await page.getByLabel("E-mail").fill(email);
await page.getByLabel("Senha", { exact: true }).fill("provisoria-e2e-1");
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL("**/trocar-senha", { timeout: 60000 });
await page.getByRole("heading", { name: "Trocar senha" }).waitFor();
await page.screenshot({ path: `${shots}/trocar-senha.png` });

// Tentar abrir outra tela volta para a troca.
await page.goto(`${FRONT}/dashboard`);
await page.waitForURL("**/trocar-senha", { timeout: 60000 });

await page.getByLabel("Senha provisória").fill("provisoria-e2e-1");
await page.getByLabel("Nova senha", { exact: true }).fill("curta");
await page.getByLabel("Confirme a nova senha").fill("curta");
await page.getByRole("button", { name: "Salvar senha" }).click();
await page.getByRole("alert").filter({ hasText: "pelo menos 12" }).waitFor();

await page.getByLabel("Nova senha", { exact: true }).fill("nova-senha-e2e-123");
await page.getByLabel("Confirme a nova senha").fill("nova-senha-e2e-123");
await page.getByRole("button", { name: "Salvar senha" }).click();
await page.waitForURL("**/dashboard", { timeout: 60000 });
await page.screenshot({ path: `${shots}/recepcao-hoje-pre.png` });
await page.locator('[title*="Carla Recepção"]').first().waitFor({ state: "attached", timeout: 30000 });
const nav = await page.getByRole("navigation").first().innerText();
assert.ok(!nav.includes("Gestão"), "recepção não vê Gestão");
assert.ok(!nav.includes("Usuários"), "recepção não vê Usuários");
await page.screenshot({ path: `${shots}/recepcao-hoje.png` });
assert.deepEqual(errors, []);
await browser.close();
console.log("e2e senha provisória OK");
