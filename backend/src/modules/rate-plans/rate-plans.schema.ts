import { z } from 'zod';
import { hotelCivilDateToUtc } from '../../utils/reservation.js';
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => hotelCivilDateToUtc(v) !== null, 'Data inválida.');
export const ratePlanSchema = z.object({
  name: z.string().trim().min(2).max(100),
  billingMode: z.enum(['daily', 'package']),
  /** Só o pacote tem datas; a diária especial vale em qualquer data. */
  validFrom: date.nullable().optional(), validUntil: date.nullable().optional(),
  minimumNights: z.number().int().min(1).max(365).default(1),
  active: z.boolean().default(true),
  rates: z.array(z.object({
    categoryId: z.string().uuid(), mealPlan: z.enum(['breakfast', 'half_board']),
    occupancy: z.enum(['single', 'couple']),
    amount: z.number().finite().positive().max(1000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7, 'Use até duas casas decimais.')
  }).strict()).min(1).max(400),
  version: z.number().int().positive().optional()
}).strict().superRefine((v, ctx) => {
  if (v.billingMode === 'package') {
    if (!v.validFrom) ctx.addIssue({ code: 'custom', path: ['validFrom'], message: 'Informe a entrada do pacote.' });
    if (!v.validUntil) ctx.addIssue({ code: 'custom', path: ['validUntil'], message: 'Informe a saída do pacote.' });
    if (v.validFrom && v.validUntil && v.validUntil <= v.validFrom) ctx.addIssue({ code: 'custom', path: ['validUntil'], message: 'A saída deve ser posterior à entrada.' });
  }
  const keys = v.rates.map(r => `${r.categoryId}:${r.mealPlan}:${r.occupancy}`);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', path: ['rates'], message: 'Há valores repetidos para a mesma categoria, alimentação e ocupação.' });
});
export type RatePlan = Omit<z.infer<typeof ratePlanSchema>, 'validFrom' | 'validUntil'> & { id: string; version: number; validFrom: string | null; validUntil: string | null };
export const ratePlanIdSchema = z.object({ id: z.string().uuid() });
