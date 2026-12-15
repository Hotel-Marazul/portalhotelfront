import type { PoolClient } from 'pg';
import { pool } from '../../db/client.js';
import { HttpError } from '../../utils/http-error.js';
import type { RatePlan } from './rate-plans.schema.js';
export async function listRatePlans(client: Pick<PoolClient, 'query'> = pool, id?: string): Promise<RatePlan[]> {
  const result = await client.query(`SELECT p.id, p.name, p.billing_mode AS "billingMode", p.valid_from::text AS "validFrom",
    p.valid_until::text AS "validUntil", p.minimum_nights AS "minimumNights", p.active, p.version,
    p.festive_from::text AS "festiveFrom", p.festive_until::text AS "festiveUntil", p.weekend_max_nights AS "weekendMaxNights",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('categoryId',r.category_id,'mealPlan',r.meal_plan,'occupancy',r.occupancy,'amount',r.amount::float8)
      ORDER BY r.category_id,r.meal_plan,r.occupancy) FROM rate_plan_prices r WHERE r.plan_id=p.id),'[]') AS rates
    FROM rate_plans p WHERE ($1::uuid IS NULL OR p.id=$1) ORDER BY p.active DESC,p.valid_from,p.name LIMIT 500`, [id ?? null]);
  return result.rows;
}
export async function loadRatePlan(id: string, version: number | undefined, client: Pick<PoolClient, 'query'> = pool): Promise<RatePlan> {
  // A shared lock keeps prices stable until the surrounding reservation transaction commits.
  const lock = await client.query('SELECT id, version, active FROM rate_plans WHERE id=$1 FOR SHARE', [id]);
  if (!lock.rows[0] || !lock.rows[0].active) throw new HttpError(409, 'Tarifa indisponível. Selecione outra tarifa.');
  if (version === undefined || lock.rows[0].version !== version) throw new HttpError(409, 'A tarifa mudou. Atualize a seleção e confira o novo valor.');
  const plans = await listRatePlans(client, id);
  const plan = plans.find(p => p.id === id);
  if (!plan || !plan.active || plan.version !== version) throw new HttpError(409, 'Tarifa indisponível.');
  return plan;
}
