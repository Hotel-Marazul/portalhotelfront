import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { diffFields, recordAudit } from "../audit/audit.service.js";
import type { AuditActor } from "../audit/audit.types.js";
import type { CreateExpenseBody, ExpenseCategory, ExpenseStatus, UpdateExpenseBody } from "./expenses.schema.js";
import { money } from "./finance.service.js";
import { findSeason, hotelToday, inTransaction } from "./seasons.service.js";

interface ExpenseRow {
  id: string;
  season_id: string;
  season_name: string;
  supplier: string;
  category: ExpenseCategory;
  description: string;
  invoice_date: string | null;
  amount: string;
  due_date: string;
  paid_on: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  version: number;
  created_at: Date;
}

const EXPENSE_SELECT = `
  SELECT e.id, e.season_id, s.name AS season_name, e.supplier, e.category, e.description,
         e.invoice_date::text AS invoice_date, e.amount::text AS amount, e.due_date::text AS due_date,
         e.paid_on::text AS paid_on, e.voided_at, e.void_reason, e.version, e.created_at
  FROM expenses e JOIN seasons s ON s.id = e.season_id`;

/** Situação: anulada, paga, vencida (vencimento antes de hoje no fuso do hotel) ou a pagar. */
export function expenseStatus(row: Pick<ExpenseRow, "voided_at" | "paid_on" | "due_date">, today: string): ExpenseStatus {
  if (row.voided_at) return "voided";
  if (row.paid_on) return "paid";
  return row.due_date < today ? "overdue" : "open";
}

function toExpense(row: ExpenseRow, today: string) {
  return {
    id: row.id,
    seasonId: row.season_id,
    seasonName: row.season_name,
    supplier: row.supplier,
    category: row.category,
    description: row.description,
    invoiceDate: row.invoice_date,
    amount: money(row.amount),
    dueDate: row.due_date,
    paidOn: row.paid_on,
    status: expenseStatus(row, today),
    voidedAt: row.voided_at?.toISOString() ?? null,
    voidReason: row.void_reason,
    version: row.version,
    createdAt: row.created_at.toISOString()
  };
}

export type Expense = ReturnType<typeof toExpense>;

const STATUS_FILTERS: Record<ExpenseStatus, string> = {
  voided: "e.voided_at IS NOT NULL",
  paid: "e.voided_at IS NULL AND e.paid_on IS NOT NULL",
  overdue: "e.voided_at IS NULL AND e.paid_on IS NULL AND e.due_date < $2::date",
  open: "e.voided_at IS NULL AND e.paid_on IS NULL AND e.due_date >= $2::date"
};

export async function listExpenses(seasonId: string, status: ExpenseStatus | undefined): Promise<Expense[]> {
  await findSeason(pool, seasonId);
  const today = hotelToday();
  const result = await pool.query<ExpenseRow>(
    `${EXPENSE_SELECT}
     WHERE e.season_id = $1 ${status ? `AND ${STATUS_FILTERS[status]}` : ""}
     ORDER BY (e.voided_at IS NOT NULL), (e.paid_on IS NOT NULL), e.due_date, e.created_at
     LIMIT 500`,
    status === "open" || status === "overdue" ? [seasonId, today] : [seasonId]
  );
  return result.rows.map((row) => toExpense(row, today));
}

async function loadExpense(client: Pick<PoolClient, "query">, id: string, lock: boolean): Promise<ExpenseRow> {
  const result = await client.query<ExpenseRow>(`${EXPENSE_SELECT} WHERE e.id = $1 ${lock ? "FOR UPDATE OF e" : ""}`, [id]);
  if (!result.rows[0]) throw new HttpError(404, "Despesa não encontrada.");
  return result.rows[0];
}

async function assertSeason(client: PoolClient, seasonId: string): Promise<string> {
  const season = await client.query<{ name: string }>("SELECT name FROM seasons WHERE id = $1", [seasonId]);
  if (!season.rows[0]) throw new HttpError(400, "Escolha uma temporada cadastrada.");
  return season.rows[0].name;
}

/** Os campos que o Histórico compara, com a temporada pelo nome. */
function auditFields(values: {
  seasonName: string; supplier: string; category: string; description: string;
  invoiceDate: string | null; amount: number | string; dueDate: string; paidOn: string | null;
}) {
  return {
    season: values.seasonName,
    supplier: values.supplier,
    category: values.category,
    description: values.description,
    invoiceDate: values.invoiceDate,
    amount: values.amount,
    dueDate: values.dueDate,
    paidOn: values.paidOn
  };
}

export async function createExpense(actor: AuditActor, body: CreateExpenseBody): Promise<Expense> {
  return inTransaction(async (client) => {
    const seasonName = await assertSeason(client, body.seasonId);
    const id = randomUUID();
    await client.query(
      `INSERT INTO expenses (id, season_id, supplier, category, description, invoice_date, amount, due_date, paid_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [id, body.seasonId, body.supplier, body.category, body.description, body.invoiceDate, body.amount, body.dueDate, body.paidOn, actor.userId]
    );
    await recordAudit(client, actor, {
      action: "expense_created",
      target: { type: "expense", id },
      details: { supplier: body.supplier, category: body.category, amount: body.amount, dueDate: body.dueDate, season: seasonName }
    });
    return toExpense(await loadExpense(client, id, false), hotelToday());
  });
}

/** Edita campos e o "pago em". Versão diferente da lida, ou despesa anulada, dá 409. */
export async function updateExpense(actor: AuditActor, id: string, body: UpdateExpenseBody): Promise<Expense> {
  return inTransaction(async (client) => {
    const current = await loadExpense(client, id, true);
    if (current.voided_at) throw new HttpError(409, "Despesa anulada não pode ser alterada.");
    if (current.version !== body.version) throw new HttpError(409, "A despesa mudou enquanto você editava. Recarregue antes de salvar.");
    const seasonName = await assertSeason(client, body.seasonId);
    const changes = diffFields(
      auditFields({
        seasonName: current.season_name, supplier: current.supplier, category: current.category, description: current.description,
        invoiceDate: current.invoice_date, amount: current.amount, dueDate: current.due_date, paidOn: current.paid_on
      }),
      auditFields({ seasonName, ...body })
    );
    if (Object.keys(changes).length === 0) return toExpense(current, hotelToday());

    await client.query(
      `UPDATE expenses
       SET season_id = $2, supplier = $3, category = $4, description = $5, invoice_date = $6, amount = $7,
           due_date = $8, paid_on = $9, version = version + 1, updated_at = now()
       WHERE id = $1`,
      [id, body.seasonId, body.supplier, body.category, body.description, body.invoiceDate, body.amount, body.dueDate, body.paidOn]
    );
    await recordAudit(client, actor, { action: "expense_updated", target: { type: "expense", id }, details: { supplier: body.supplier, changes } });
    return toExpense(await loadExpense(client, id, false), hotelToday());
  });
}

/** Anular tira a despesa das somas e a guarda com quem, quando e por quê. Não volta atrás. */
export async function voidExpense(actor: AuditActor, id: string, reason: string): Promise<Expense> {
  return inTransaction(async (client) => {
    const current = await loadExpense(client, id, true);
    if (current.voided_at) throw new HttpError(409, "Essa despesa já foi anulada.");
    await client.query(
      `UPDATE expenses
       SET voided_at = now(), voided_by = $2, void_reason = $3, version = version + 1, updated_at = now()
       WHERE id = $1`,
      [id, actor.userId, reason]
    );
    await recordAudit(client, actor, {
      action: "expense_voided",
      target: { type: "expense", id },
      details: { supplier: current.supplier, amount: money(current.amount), reason }
    });
    return toExpense(await loadExpense(client, id, false), hotelToday());
  });
}
