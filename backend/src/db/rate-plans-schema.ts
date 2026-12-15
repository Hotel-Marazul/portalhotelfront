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
  );
  -- Desde 2026-12-07 a diária especial vale em qualquer data (a recepção escolhe); só o pacote tem entrada e saída.
  ALTER TABLE rate_plans ALTER COLUMN valid_from DROP NOT NULL, ALTER COLUMN valid_until DROP NOT NULL;
  UPDATE rate_plans SET valid_from = NULL, valid_until = NULL WHERE billing_mode = 'daily' AND valid_from IS NOT NULL;
  ALTER TABLE rate_plans DROP CONSTRAINT IF EXISTS rate_plans_dates_by_mode;
  ALTER TABLE rate_plans ADD CONSTRAINT rate_plans_dates_by_mode CHECK (
    (billing_mode = 'daily' AND valid_from IS NULL AND valid_until IS NULL)
    OR (billing_mode = 'package' AND valid_from IS NOT NULL AND valid_until IS NOT NULL)
  );
  -- Quando o agente do WhatsApp cota a diária especial (add-whatsapp-detailed-quote). Não mudam o preço da reserva.
  ALTER TABLE rate_plans
    ADD COLUMN IF NOT EXISTS festive_from DATE NULL,
    ADD COLUMN IF NOT EXISTS festive_until DATE NULL,
    ADD COLUMN IF NOT EXISTS weekend_max_nights INTEGER NULL;
  ALTER TABLE rate_plans DROP CONSTRAINT IF EXISTS rate_plans_quote_rules;
  ALTER TABLE rate_plans ADD CONSTRAINT rate_plans_quote_rules CHECK (
    ((festive_from IS NULL) = (festive_until IS NULL))
    AND (festive_until IS NULL OR festive_until >= festive_from)
    AND (weekend_max_nights IS NULL OR weekend_max_nights BETWEEN 1 AND 14)
    AND (billing_mode = 'daily' OR (festive_from IS NULL AND weekend_max_nights IS NULL))
  );`);
}
