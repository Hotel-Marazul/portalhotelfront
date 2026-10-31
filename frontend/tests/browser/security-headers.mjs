import assert from "node:assert/strict";

const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.PORTALHOTEL_QA_URL ?? "http://127.0.0.1:3347";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});

try {
  const context = await browser.newContext();
  // Dados fictícios: o teste não autentica nem acessa o banco operacional.
  await context.route("**/api/**", route => route.fulfill({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ message: "Credenciais inválidas." }),
  }));
  const page = await context.newPage();
  const errors = [];
  const violations = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/violat|refused/i.test(message.text()) && /content security policy|script-src|connect-src|img-src/i.test(message.text())) {
      violations.push(message.text());
    }
  });

  for (const path of ["/", "/login"]) {
    const response = await page.goto(base + path);
    assert.ok(response.headers()["content-security-policy"], `${path} impõe CSP`);
    assert.equal(response.headers()["content-security-policy-report-only"], undefined);
    await page.locator("h1").waitFor();
  }
  await page.getByLabel("E-mail", { exact: true }).fill("fixture@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Mostrar senha", exact: true }).click();
  assert.equal(await page.getByLabel("Senha", { exact: true }).getAttribute("type"), "text");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "Credenciais inválidas." }).waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, [], "hidratação e login funcionam sem violar a CSP");

  // Origem reservada e interceptada: nenhuma conexão externa é realizada.
  let probeRequests = 0;
  await context.route("https://csp-denied.example/security-probe.js", route => {
    probeRequests++;
    return route.fulfill({ contentType: "text/javascript", body: "window.cspProbeExecuted = true;" });
  });
  const blocked = await page.evaluate(() => new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 3000);
    document.addEventListener("securitypolicyviolation", event => {
      if (event.blockedURI === "https://csp-denied.example/security-probe.js") {
        clearTimeout(timer);
        resolve(event.disposition === "enforce");
      }
    });
    const script = document.createElement("script");
    script.src = "https://csp-denied.example/security-probe.js";
    document.head.appendChild(script);
  }));
  assert.equal(blocked, true, "script externo é bloqueado pelo navegador");
  assert.equal(probeRequests, 0, "o script bloqueado não gera requisição");
  console.log("PASS: CSP imposta, hidratação e login preservados, script externo bloqueado antes da conexão.");
} finally {
  await browser.close();
}
