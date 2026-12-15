import { randomUUID } from 'crypto';
import { Router } from 'express';
import { pool } from '../../db/client.js';
import { requireRole } from '../../middlewares/require-role.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { HttpError } from '../../utils/http-error.js';
import { ratePlanIdSchema, ratePlanSchema } from './rate-plans.schema.js';
import { listRatePlans } from './rate-plans.service.js';
import type { RatePlan } from './rate-plans.schema.js';
import { auditActor, diffFields, recordAudit } from '../audit/audit.service.js';

const MEAL_LABELS = { breakfast: 'café', half_board: 'meia pensão' } as const;
const OCCUPANCY_LABELS = { single: 'individual', couple: 'casal' } as const;

/** Campos do plano e cada valor como `amount:Categoria · alimentação · ocupação`. */
function ratePlanFields(plan: Pick<RatePlan, 'name' | 'billingMode' | 'validFrom' | 'validUntil' | 'minimumNights' | 'active' | 'rates' | 'festiveFrom' | 'festiveUntil' | 'weekendMaxNights'>, categoryNames: Map<string, string>) {
  const fields: Record<string, number | string | boolean | null> = {
    name: plan.name, billingMode: plan.billingMode, validFrom: plan.validFrom, validUntil: plan.validUntil,
    minimumNights: plan.minimumNights, active: plan.active,
    festiveFrom: plan.festiveFrom ?? null, festiveUntil: plan.festiveUntil ?? null, weekendMaxNights: plan.weekendMaxNights ?? null
  };
  for (const rate of plan.rates) {
    fields[`amount:${categoryNames.get(rate.categoryId) ?? rate.categoryId} · ${MEAL_LABELS[rate.mealPlan]} · ${OCCUPANCY_LABELS[rate.occupancy]}`] = rate.amount;
  }
  return fields;
}
export const ratePlansRouter = Router();
ratePlansRouter.get('/rate-plans', asyncHandler(async (_req, res) => { res.json(await listRatePlans()); }));
for (const method of ['post','put'] as const) {
  ratePlansRouter[method](method === 'post' ? '/rate-plans' : '/rate-plans/:id', requireRole('admin'),
    validate({ body: ratePlanSchema, ...(method === 'put' ? { params: ratePlanIdSchema } : {}) }), asyncHandler(async (req,res) => {
      const parsed = ratePlanSchema.parse(req.body);
      const daily = parsed.billingMode === 'daily';
      const body = { ...parsed, validFrom: daily ? null : parsed.validFrom ?? null, validUntil: daily ? null : parsed.validUntil ?? null,
        festiveFrom: daily ? parsed.festiveFrom ?? null : null, festiveUntil: daily ? parsed.festiveUntil ?? null : null,
        weekendMaxNights: daily ? parsed.weekendMaxNights ?? null : null };
      const id = method === 'post' ? randomUUID() : String(req.params.id);
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const before = method === 'put' ? (await listRatePlans(db, id)).find(p => p.id === id) ?? null : null;
        if (method === 'put') {
          const updated = await db.query(`UPDATE rate_plans SET name=$2,billing_mode=$3,valid_from=$4,valid_until=$5,
            minimum_nights=$6,active=$7,festive_from=$9,festive_until=$10,weekend_max_nights=$11,version=version+1,updated_at=NOW()
            WHERE id=$1 AND version=$8 RETURNING id`,
            [id,body.name,body.billingMode,body.validFrom,body.validUntil,body.minimumNights,body.active,body.version,
              body.festiveFrom,body.festiveUntil,body.weekendMaxNights]);
          if (!updated.rowCount) throw new HttpError(409,'A tarifa mudou. Recarregue antes de salvar.');
          await db.query('DELETE FROM rate_plan_prices WHERE plan_id=$1',[id]);
        } else {
          await db.query(`INSERT INTO rate_plans(id,name,billing_mode,valid_from,valid_until,minimum_nights,active,festive_from,festive_until,weekend_max_nights)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,body.name,body.billingMode,body.validFrom,body.validUntil,body.minimumNights,body.active,
              body.festiveFrom,body.festiveUntil,body.weekendMaxNights]);
        }
        const categories = await db.query('SELECT id FROM categories WHERE id=ANY($1::uuid[]) AND (active OR $2=FALSE)',[body.rates.map(r=>r.categoryId),body.active]);
        const allowed = new Set(categories.rows.map(r=>r.id));
        if (body.rates.some(r=>!allowed.has(r.categoryId))) throw new HttpError(400,'Escolha categorias ativas.');
        for (const rate of body.rates) await db.query('INSERT INTO rate_plan_prices(plan_id,category_id,meal_plan,occupancy,amount) VALUES($1,$2,$3,$4,$5)',[id,rate.categoryId,rate.mealPlan,rate.occupancy,rate.amount]);
        const saved = (await listRatePlans(db, id)).find(p=>p.id===id);
        const categoryIds = [...new Set([...(before?.rates ?? []), ...body.rates].map(r => r.categoryId))];
        const names = new Map((await db.query<{ id: string; name: string }>('SELECT id, name FROM categories WHERE id=ANY($1::uuid[])', [categoryIds])).rows.map(r => [r.id, r.name]));
        const changes = diffFields(before ? ratePlanFields(before, names) : null, ratePlanFields(body, names));
        if (Object.keys(changes).length > 0) {
          await recordAudit(db, auditActor(req), { action: 'rate_plan_changed', target: { type: 'rate_plan', id }, details: { name: body.name, changes } });
        }
        await db.query('COMMIT');
        res.status(method==='post'?201:200).json(saved);
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
    }));
}
