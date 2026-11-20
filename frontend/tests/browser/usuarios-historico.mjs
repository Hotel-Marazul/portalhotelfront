// Conferência no navegador contra um backend e um banco DESCARTÁVEIS (nunca o de produção).
// Pré-requisitos, no backend: banco portal_hotel_e2e vazio e
//   DB_NAME=portal_hotel_e2e PORT=5099 CORS_ORIGINS=http://localhost:3399 WHATSAPP_ENABLED=false \
//   BOOTSTRAP_ADMIN_NAME="Dono E2E" BOOTSTRAP_ADMIN_EMAIL=dono@e2e.test BOOTSTRAP_ADMIN_PASSWORD=senha-dono-e2e-123 npx tsx src/server.ts
// No frontend: NEXT_PUBLIC_API_URL=http://localhost:5099 npx next dev -p 3399
// Uso: node tests/browser/usuarios-historico.mjs <pasta-para-capturas> <DB_USER> (insere registros pelo psql do container marazul-db)
const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const FRONT = "http://localhost:3399";
const shots = process.argv[2];
const dbUser = process.argv[3];

// 40 registros sintéticos de login certo, para a paginação ter mais de uma página.
execFileSync("docker", ["exec", "-i", "marazul-db", "psql", "-U", dbUser, "-d", "portal_hotel_e2e", "-v", "ON_ERROR_STOP=1", "-c",
  `INSERT INTO audit_events (id, occurred_at, actor_user_id, actor_email, action, target_type, target_id, ip, user_agent, details)
   SELECT gen_random_uuid(), now() - (n || ' minutes')::interval, u.id, u.email, 'login_succeeded', 'user', u.id::text, '10.0.0.' || n,
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', '{}'
   FROM generate_series(10, 49) n, (SELECT id, email FROM users WHERE email = 'dono@e2e.test') u`]);

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
// Uma senha errada antes de entrar, para aparecer como falha.
await page.goto(`${FRONT}/login`);
await page.getByLabel("E-mail").fill("dono@e2e.test");
await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
await page.getByRole("button", { name: "Entrar" }).click();
await page.getByRole("alert").waitFor();
await page.getByLabel("Senha", { exact: true }).fill("senha-dono-e2e-123");
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL("**/gestao", { timeout: 60000 });

await page.goto(`${FRONT}/usuarios`);
await page.getByRole("tab", { name: "Histórico" }).click();
const table = page.getByRole("table", { name: "Histórico de acessos e mudanças" });
await table.getByText("Entrou").first().waitFor();
const counter = page.getByText(/^1–25 de \d+$/);
await counter.waitFor();
const total = Number((await counter.innerText()).split(" de ")[1]);
assert.ok(total > 25, `mais de uma página (${total})`);
assert.deepEqual(await page.evaluate(() => {
  const main = document.querySelector("#main-content > div");
  return { doc: document.documentElement.scrollHeight <= window.innerHeight, panel: main.scrollHeight <= main.clientHeight };
}), { doc: true, panel: true }, "1440×900 sem rolagem da página");
await page.screenshot({ path: `${shots}/historico-1440.png` });

await page.getByRole("button", { name: "Mais antigos" }).click();
await page.getByText(new RegExp(`^26–${Math.min(50, total)} de ${total}$`)).waitFor();
assert.ok(await table.getByRole("row").count() > 1, "segunda página com linhas");

await page.getByLabel("Tipo").selectOption("login_failed");
await page.getByText(/^1–\d+ de \d+$/).waitFor();
await table.getByRole("cell", { name: "Senha errada", exact: true }).first().waitFor();
assert.equal(await table.getByText("Entrou", { exact: true }).count(), 0, "filtro por tipo");

await page.getByLabel("Tipo").selectOption("user_created");
await page.getByLabel("Pessoa").selectOption({ label: "Dono E2E" });
await table.getByText("Usuário criado").first().waitFor();
await page.getByRole("radio", { name: "7 dias" }).click();
await table.getByText("Usuário criado").first().waitFor();
await page.screenshot({ path: `${shots}/historico-filtro.png` });

const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await phone.goto(`${FRONT}/login`);
await phone.getByLabel("E-mail").fill("dono@e2e.test");
await phone.getByLabel("Senha", { exact: true }).fill("senha-dono-e2e-123");
await phone.getByRole("button", { name: "Entrar" }).click();
await phone.waitForURL("**/gestao", { timeout: 60000 });
await phone.goto(`${FRONT}/usuarios`);
await phone.getByRole("tab", { name: "Histórico" }).click();
await phone.getByRole("table", { name: "Histórico de acessos e mudanças" }).getByText("Entrou").first().waitFor();
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "sem rolagem horizontal");
await phone.screenshot({ path: `${shots}/historico-celular.png` });

assert.deepEqual(errors, []);
await browser.close();
console.log("e2e histórico OK");
