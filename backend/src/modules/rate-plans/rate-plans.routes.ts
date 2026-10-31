import { randomUUID } from 'crypto';
import { Router } from 'express';
import { pool } from '../../db/client.js';
import { requireRole } from '../../middlewares/require-role.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { HttpError } from '../../utils/http-error.js';
import { ratePlanIdSchema, ratePlanSchema } from './rate-plans.schema.js';
import { listRatePlans } from './rate-plans.service.js';
export const ratePlansRouter = Router();
ratePlansRouter.get('/rate-plans', asyncHandler(async (_req, res) => { res.json(await listRatePlans()); }));
for (const method of ['post','put'] as const) {
  ratePlansRouter[method](method === 'post' ? '/rate-plans' : '/rate-plans/:id', requireRole('admin'),
    validate({ body: ratePlanSchema, ...(method === 'put' ? { params: ratePlanIdSchema } : {}) }), asyncHandler(async (req,res) => {
      const body = ratePlanSchema.parse(req.body);
      const id = method === 'post' ? randomUUID() : String(req.params.id);
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        if (method === 'put') {
          const updated = await db.query(`UPDATE rate_plans SET name=$2,billing_mode=$3,valid_from=$4,valid_until=$5,
            minimum_nights=$6,active=$7,version=version+1,updated_at=NOW() WHERE id=$1 AND version=$8 RETURNING id`,
            [id,body.name,body.billingMode,body.validFrom,body.validUntil,body.minimumNights,body.active,body.version]);
          if (!updated.rowCount) throw new HttpError(409,'A tarifa mudou. Recarregue antes de salvar.');
          await db.query('DELETE FROM rate_plan_prices WHERE plan_id=$1',[id]);
        } else {
          await db.query(`INSERT INTO rate_plans(id,name,billing_mode,valid_from,valid_until,minimum_nights,active)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,body.name,body.billingMode,body.validFrom,body.validUntil,body.minimumNights,body.active]);
        }
        const categories = await db.query('SELECT id FROM categories WHERE id=ANY($1::uuid[]) AND (active OR $2=FALSE)',[body.rates.map(r=>r.categoryId),body.active]);
        const allowed = new Set(categories.rows.map(r=>r.id));
        if (body.rates.some(r=>!allowed.has(r.categoryId))) throw new HttpError(400,'Escolha categorias ativas.');
        for (const rate of body.rates) await db.query('INSERT INTO rate_plan_prices(plan_id,category_id,meal_plan,occupancy,amount) VALUES($1,$2,$3,$4,$5)',[id,rate.categoryId,rate.mealPlan,rate.occupancy,rate.amount]);
        const saved = (await listRatePlans(db, id)).find(p=>p.id===id);
        await db.query('COMMIT');
        res.status(method==='post'?201:200).json(saved);
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
    }));
}
