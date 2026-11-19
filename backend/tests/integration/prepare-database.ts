import { randomUUID } from "node:crypto";
import { pool } from "../../src/db/client.js";
import { initializeDatabase } from "../../src/db/init.js";

// Cada banco de teste nasce como produção: o bootstrap vira Administrador (platform_admin).
// Os testes que precisam do Gerente (admin) pegam este, criado aqui uma vez.
try {
  await initializeDatabase();
  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role)
     SELECT $1, 'Gerente teste', 'gerente-fixture@example.test', 'test-only', 'admin'
     WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`,
    [randomUUID()]
  );
} finally {
  await pool.end();
}
