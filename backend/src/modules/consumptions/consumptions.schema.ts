import { z } from "zod";

export const MAX_CONSUMPTION_QUANTITY = 99;

/** Preço em reais com até duas casas. */
export const priceSchema = z.number().finite().positive().max(100_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "Use até duas casas decimais.");

export const itemIdParamSchema = z.object({ id: z.string().uuid() });

export const itemBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  unitPrice: priceSchema
}).strict();

export const itemsQuerySchema = z.object({
  includeInactive: z.enum(["true", "false"]).optional()
});

export type ItemBody = z.infer<typeof itemBodySchema>;

export const reservationParamSchema = z.object({ id: z.string().uuid() });
export const consumptionParamSchema = z.object({ id: z.string().uuid(), consumptionId: z.string().uuid() });

export const launchBodySchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(MAX_CONSUMPTION_QUANTITY),
  idempotencyKey: z.string().uuid()
}).strict();

export const cancelBodySchema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
