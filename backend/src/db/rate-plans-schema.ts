import { pool } from './client.js';
/** Catálogo vazio: valores comerciais são cadastrados pela gerência. */
export async function migrateRatePlansSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS rate_plans (
    id UUID PRIMARY KEY, name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
    billing_mode TEXT NOT NULL CHECK (billing_mode IN ('daily','package')),
    valid_from DATE NOT NULL, valid_until DATE NOT NULL CHECK (valid_until > valid_from),
    minimum_nights INTEGER NOT NULL DEFAULT 1 CHECK (minimum_nights BETWEEN 1 AND 365),
    active BOOLEAN NOT NULL DEFAULT TRUE, version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS rate_plan_prices (
    plan_id UUID NOT NULL REFERENCES rate_plans(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(id),
    meal_plan TEXT NOT NULL CHECK (meal_plan IN ('breakfast','half_board')),
    occupancy TEXT NOT NULL CHECK (occupancy IN ('single','couple')),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0 AND amount <= 1000000),
    PRIMARY KEY (plan_id,category_id,meal_plan,occupancy)
  );`);
}
