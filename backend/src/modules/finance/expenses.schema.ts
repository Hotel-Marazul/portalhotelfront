import { z } from "zod";
import { isoDate } from "./finance.schema.js";

/** Lista fixa decidida com o dono. O rótulo em português fica no frontend. */
export const EXPENSE_CATEGORIES = [
  "food_beverage",
  "cleaning_laundry",
  "maintenance",
  "staff",
  "utilities",
  "taxes_fees",
  "other"
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_STATUSES = ["open", "overdue", "paid", "voided"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

const amount = z.number().finite().positive().max(10_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "Use até duas casas decimais.");

const fields = {
  seasonId: z.string().uuid(),
  supplier: z.string().trim().min(1).max(120),
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().max(300).default(""),
  invoiceDate: isoDate.nullable().default(null),
  amount,
  dueDate: isoDate,
  paidOn: isoDate.nullable().default(null)
};

export const createExpenseBodySchema = z.object(fields).strict();
export const updateExpenseBodySchema = z.object({ ...fields, version: z.number().int().positive() }).strict();
export const voidExpenseBodySchema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
export const expensesQuerySchema = z.object({
  seasonId: z.string().uuid(),
  status: z.enum(EXPENSE_STATUSES).optional()
});

export type CreateExpenseBody = z.infer<typeof createExpenseBodySchema>;
export type UpdateExpenseBody = z.infer<typeof updateExpenseBodySchema>;
