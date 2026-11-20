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
const stamp = Date.now();
const S = String(stamp).slice(-4);
const H = (cookie) => ({ "Content-Type": "application/json", Origin: FRONT, ...(cookie ? { Cookie: cookie } : {}) });

async function apiLogin(email, password) {
  const r = await fetch(`${API}/User/login`, { method: "POST", headers: H(), body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 200, `login ${email}`);
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await apiLogin("dono@e2e.test", "senha-dono-e2e-123");
async function ready(role, name) {
  const email = `${role}-${stamp}@e2e.test`;
  const r = await fetch(`${API}/users`, { method: "POST", headers: H(owner), body: JSON.stringify({ name, email, role, password: "provisoria-e2e-1" }) });
  assert.equal(r.status, 201);
  const c = await apiLogin(email, "provisoria-e2e-1");
  const ch = await fetch(`${API}/account/password`, { method: "POST", headers: H(c), body: JSON.stringify({ currentPassword: "provisoria-e2e-1", newPassword: "definitiva-e2e-1" }) });
  assert.equal(ch.status, 200);
  return { email, password: "definitiva-e2e-1" };
}
const manager = await ready("admin", `Gustavo Gerente ${S}`);
const desk = await ready("receptionist", `Rita Recepção ${S}`);

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] });
async function signedPage(email, password, viewport = { width: 1440, height: 900 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.errors = []; page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(`${FRONT}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000 });
  return page;
}
const noPageScroll = (page) => page.evaluate(() => {
  const main = document.querySelector("#main-content > div");
  return { doc: document.documentElement.scrollHeight <= window.innerHeight, panel: main ? main.scrollHeight <= main.clientHeight : true };
});

// Administrador
const admin = await signedPage("dono@e2e.test", "senha-dono-e2e-123");
await admin.waitForURL("**/gestao");
await admin.getByRole("link", { name: "Usuários" }).click();
await admin.waitForURL("**/usuarios");
await admin.getByRole("table", { name: "Usuários do portal" }).getByText(`Gustavo Gerente ${S}`).waitFor();

const newEmail = `noite-${stamp}@e2e.test`;
await admin.getByRole("button", { name: "Novo usuário" }).click();
await admin.getByLabel("Nome").fill(`Nina Noite ${S}`);
await admin.getByLabel("E-mail").fill(newEmail);
await admin.getByLabel("Perfil").selectOption("receptionist");
await admin.getByLabel("Senha provisória").fill("curta");
await admin.getByRole("button", { name: "Criar usuário" }).click();
await admin.getByText("Pelo menos 12 caracteres.", { exact: true }).waitFor();
await admin.getByLabel("Senha provisória").fill("provisoria-noite-1");
await admin.getByRole("button", { name: "Criar usuário" }).click();
const row = admin.getByRole("row").filter({ hasText: `Nina Noite ${S}` });
await row.getByText("Senha provisória").waitFor();
await row.getByText("Nunca entrou").waitFor();

await row.getByRole("button", { name: `Editar Nina Noite ${S}` }).click();
await admin.getByLabel("Nome").fill(`Nina Turno da Noite ${S}`);
await admin.getByLabel("Perfil").selectOption("admin");
await admin.getByRole("button", { name: "Salvar", exact: true }).click();
const edited = admin.getByRole("row").filter({ hasText: `Nina Turno da Noite ${S}` });
await edited.getByText("Gerente").waitFor();

await edited.getByRole("button", { name: `Redefinir senha de Nina Turno da Noite ${S}` }).click();
await admin.getByLabel("Senha provisória").fill("outra-provisoria-1");
await admin.getByRole("button", { name: "Redefinir", exact: true }).click();
await admin.getByText("Senha redefinida.").waitFor();

await edited.getByRole("button", { name: `Desativar Nina Turno da Noite ${S}` }).click();
await admin.getByRole("alertdialog").getByRole("button", { name: "Desativar" }).click();
await edited.getByText("Desativado").waitFor();

// E-mail repetido de alguém desativado: 409 com o aviso e o atalho para reativar.
await admin.getByRole("button", { name: "Novo usuário" }).click();
await admin.getByLabel("Nome").fill("Repetida");
await admin.getByLabel("E-mail").fill(newEmail.toUpperCase());
await admin.getByLabel("Senha provisória").fill("provisoria-noite-2");
await admin.getByRole("button", { name: "Criar usuário" }).click();
await admin.getByText("Já existe um usuário desativado com esse e-mail. Reative a conta.").waitFor();
await admin.getByRole("button", { name: "Reativar conta" }).click();
await admin.getByRole("alertdialog").getByRole("button", { name: "Reativar" }).click();
await edited.getByRole("button", { name: `Editar Nina Turno da Noite ${S}` }).waitFor();

// Último Administrador não se rebaixa: a mensagem do 409 aparece.
const me = admin.getByRole("row").filter({ hasText: "(você)" });
assert.equal(await me.getByRole("button", { name: /Desativar/ }).count(), 0, "sem desativar a si mesmo");
await me.getByRole("button", { name: /^Editar/ }).click();
await admin.getByLabel("Perfil").selectOption("admin");
await admin.getByRole("button", { name: "Salvar", exact: true }).click();
await admin.getByText("O portal precisa de pelo menos um Administrador ativo.").waitFor();
await admin.keyboard.press("Escape");
await admin.waitForTimeout(400);

assert.deepEqual(await noPageScroll(admin), { doc: true, panel: true }, "1440×900 sem rolagem");
await admin.screenshot({ path: `${shots}/usuarios-1440.png` });

// Gerente e Recepção não veem nem abrem Usuários.
for (const [account, home] of [[manager, "/gestao"], [desk, "/dashboard"]]) {
  const page = await signedPage(account.email, account.password);
  await page.waitForURL(`**${home}`);
  assert.equal(await page.getByRole("link", { name: "Usuários" }).count(), 0, `${account.email} sem o item`);
  await page.goto(`${FRONT}/usuarios`);
  await page.waitForURL(`**${home}`, { timeout: 60000 });
  assert.deepEqual(page.errors, []);
}

// Celular.
const phone = await signedPage("dono@e2e.test", "senha-dono-e2e-123", { width: 390, height: 844 });
await phone.goto(`${FRONT}/usuarios`);
await phone.getByRole("table", { name: "Usuários do portal" }).getByText(`Gustavo Gerente ${S}`).waitFor();
const overflowX = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert.equal(overflowX, false, "sem rolagem horizontal no celular");
assert.ok(await phone.getByRole("button", { name: /^Desativar Gustavo/ }).first().isVisible(), "desativar visível no celular");
await phone.screenshot({ path: `${shots}/usuarios-celular.png`, fullPage: true });

assert.deepEqual(admin.errors, []);
await browser.close();
console.log("e2e usuários OK");
