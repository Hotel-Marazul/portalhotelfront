import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(readFileSync(new URL("../next.config.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

async function headersFor(mode) {
  const exports = {};
  const env = { NODE_ENV: mode, NEXT_PUBLIC_API_URL: "https://app.hotel.example" };
  new Function("exports", "process", compiled)(exports, { env });
  const [{ headers }] = await exports.default.headers();
  return new Map(headers.map(({ key, value }) => [key, value]));
}

test("produção impõe CSP sem eval e limita recursos às origens autorizadas", async () => {
  const headers = await headersFor("production");
  assert.equal(headers.has("Content-Security-Policy-Report-Only"), false);
  const policy = headers.get("Content-Security-Policy");
  assert.ok(policy);
  for (const directive of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "connect-src 'self' https://app.hotel.example"]) {
    assert.ok(policy.split("; ").includes(directive), directive);
  }
  assert.equal(policy.includes("'unsafe-eval'"), false);
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.ok(headers.has("Strict-Transport-Security"));
});

test("desenvolvimento mantém a política em relatório para não bloquear ferramentas locais", async () => {
  const headers = await headersFor("development");
  assert.equal(headers.has("Content-Security-Policy"), false);
  assert.ok(headers.get("Content-Security-Policy-Report-Only").includes("'unsafe-eval'"));
});
