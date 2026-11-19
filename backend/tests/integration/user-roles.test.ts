import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { pool } from "../../src/db/client.js";
import { env } from "../../src/config/env.js";
import { initializeDatabase } from "../../src/db/init.js";

const insertUser = `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, 'Legado', $2, 'test-only', $3)`;

test("usuário gravado como manager vira receptionist e o banco passa a recusar manager", async () => {
  await initializeDatabase();

  const legacyId = randomUUID();
  const ownerId = randomUUID();
  const client = await pool.connect();
  try {
    // Recria o estado anterior à migração: a restrição ainda aceita `manager`.
    await client.query("BEGIN");
    await client.query("ALTER TABLE users DROP CONSTRAINT users_role_check");
    await client.query(
      "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('platform_admin', 'admin', 'manager', 'receptionist'))"
    );
    await client.query(insertUser, [legacyId, `legacy-${legacyId}@example.test`, "manager"]);
    await client.query(insertUser, [ownerId, `owner-${ownerId}@example.test`, "platform_admin"]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  try {
    await initializeDatabase();

    const migrated = await pool.query<{ role: string }>("SELECT role FROM users WHERE id = $1", [legacyId]);
    assert.equal(migrated.rows[0]?.role, "receptionist");

    const rejectedId = randomUUID();
    await assert.rejects(
      pool.query(insertUser, [rejectedId, `legacy-${rejectedId}@example.test`, "manager"]),
      /users_role_check/
    );

    // Rodar de novo não deve mexer em nada.
    await initializeDatabase();
    const again = await pool.query<{ role: string }>("SELECT role FROM users WHERE id = $1", [legacyId]);
    assert.equal(again.rows[0]?.role, "receptionist");

    // O Administrador que já existia sobrevive à migração legada.
    const owner = await pool.query<{ role: string }>("SELECT role FROM users WHERE id = $1", [ownerId]);
    assert.equal(owner.rows[0]?.role, "platform_admin");
  } finally {
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[legacyId, ownerId]]);
  }
});

test("sem Administrador, o usuário do bootstrap é promovido uma vez e ninguém é rebaixado", async () => {
  await initializeDatabase();
  const previousEmail = env.BOOTSTRAP_ADMIN_EMAIL;
  const bootstrapId = randomUUID();
  const managerId = randomUUID();
  const bootstrapEmail = `bootstrap-${bootstrapId}@example.test`;
  const existingAdmins = await pool.query<{ id: string }>("SELECT id FROM users WHERE role = 'platform_admin'");

  try {
    await pool.query("UPDATE users SET role = 'admin' WHERE role = 'platform_admin'");
    await pool.query(insertUser, [bootstrapId, bootstrapEmail.toUpperCase(), "admin"]);
    await pool.query(insertUser, [managerId, `gerente-${managerId}@example.test`, "admin"]);
    env.BOOTSTRAP_ADMIN_EMAIL = bootstrapEmail;

    await initializeDatabase();
    const roles = async () => new Map(
      (await pool.query<{ id: string; role: string }>("SELECT id, role FROM users WHERE id = ANY($1::uuid[])", [[bootstrapId, managerId]]))
        .rows.map((row) => [row.id, row.role])
    );
    assert.equal((await roles()).get(bootstrapId), "platform_admin", "bootstrap promovido, sem diferenciar maiúsculas");
    assert.equal((await roles()).get(managerId), "admin", "outro gerente continua gerente");

    // Já existe Administrador: subir de novo, mesmo apontando para outro e-mail, não muda nada.
    env.BOOTSTRAP_ADMIN_EMAIL = `gerente-${managerId}@example.test`;
    await initializeDatabase();
    assert.equal((await roles()).get(bootstrapId), "platform_admin");
    assert.equal((await roles()).get(managerId), "admin");
  } finally {
    env.BOOTSTRAP_ADMIN_EMAIL = previousEmail;
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[bootstrapId, managerId]]);
    if (existingAdmins.rows.length > 0) {
      await pool.query("UPDATE users SET role = 'platform_admin' WHERE id = ANY($1::uuid[])", [existingAdmins.rows.map((row) => row.id)]);
    }
  }
});

test("banco novo aceita platform_admin e recusa manager", async () => {
  await initializeDatabase();
  const id = randomUUID();
  try {
    await pool.query(insertUser, [id, `novo-${id}@example.test`, "platform_admin"]);
    await assert.rejects(pool.query(insertUser, [randomUUID(), `x-${id}@example.test`, "manager"]), /users_role_check/);
  } finally {
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
  }
});

test.after(async () => {
  await pool.end();
});
