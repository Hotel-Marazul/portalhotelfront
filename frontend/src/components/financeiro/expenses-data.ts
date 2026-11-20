import type { ChipTone } from "../ui/StatusChip";

export const EXPENSE_CATEGORY_LABELS = {
  food_beverage: "Alimentos e bebidas",
  cleaning_laundry: "Limpeza e lavanderia",
  maintenance: "Manutenção",
  staff: "Pessoal",
  utilities: "Energia, água e gás",
  taxes_fees: "Impostos e taxas",
  other: "Outros",
} as const;

export type ExpenseCategory = keyof typeof EXPENSE_CATEGORY_LABELS;
export type ExpenseStatus = "open" | "overdue" | "paid" | "voided";

export const EXPENSE_STATUS: Record<ExpenseStatus, { label: string; tone: ChipTone }> = {
  open: { label: "A pagar", tone: "neutral" },
  overdue: { label: "Vencida", tone: "danger" },
  paid: { label: "Paga", tone: "accent" },
  voided: { label: "Anulada", tone: "done" },
};

export interface Expense {
  id: string;
  seasonId: string;
  seasonName: string;
  supplier: string;
  category: ExpenseCategory;
  description: string;
  invoiceDate: string | null;
  amount: number;
  dueDate: string;
  paidOn: string | null;
  status: ExpenseStatus;
  voidedAt: string | null;
  voidReason: string | null;
  version: number;
  createdAt: string;
}

export interface ExpenseFormState {
  seasonId: string;
  supplier: string;
  category: ExpenseCategory | "";
  description: string;
  invoiceDate: string;
  amount: string;
  dueDate: string;
  paidOn: string;
}

export type ExpenseFormErrors = Partial<Record<keyof ExpenseFormState, string>>;

/** "1.234,56", "1234.56" ou "1234,5" → 1234.56; texto inválido → null. */
export function parseMoney(text: string): number | null {
  const clean = text.trim().replace(/^R\$\s*/, "");
  if (!clean) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

export function moneyInput(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

export function expenseForm(expense: Expense | null, seasonId: string): ExpenseFormState {
  return {
    seasonId: expense?.seasonId ?? seasonId,
    supplier: expense?.supplier ?? "",
    category: expense?.category ?? "",
    description: expense?.description ?? "",
    invoiceDate: expense?.invoiceDate ?? "",
    amount: expense ? moneyInput(expense.amount) : "",
    dueDate: expense?.dueDate ?? "",
    paidOn: expense?.paidOn ?? "",
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function validateExpenseForm(form: ExpenseFormState):
  { ok: true; body: Record<string, unknown> } | { ok: false; errors: ExpenseFormErrors } {
  const errors: ExpenseFormErrors = {};
  if (!form.seasonId) errors.seasonId = "Escolha a temporada.";
  if (!form.supplier.trim()) errors.supplier = "Informe o fornecedor.";
  if (!form.category) errors.category = "Escolha a categoria.";
  const amount = parseMoney(form.amount);
  if (amount === null) errors.amount = "Informe o total, maior que zero.";
  if (!ISO.test(form.dueDate)) errors.dueDate = "Informe o vencimento.";
  if (form.invoiceDate && !ISO.test(form.invoiceDate)) errors.invoiceDate = "Data inválida.";
  if (form.paidOn && !ISO.test(form.paidOn)) errors.paidOn = "Data inválida.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    body: {
      seasonId: form.seasonId,
      supplier: form.supplier.trim(),
      category: form.category,
      description: form.description.trim(),
      invoiceDate: form.invoiceDate || null,
      amount,
      dueDate: form.dueDate,
      paidOn: form.paidOn || null,
    },
  };
}

/** O corpo da edição a partir da despesa como está, para mudar só um campo (ex.: "pago em"). */
export function expensePayload(expense: Expense) {
  return {
    seasonId: expense.seasonId,
    supplier: expense.supplier,
    category: expense.category,
    description: expense.description,
    invoiceDate: expense.invoiceDate,
    amount: expense.amount,
    dueDate: expense.dueDate,
    paidOn: expense.paidOn,
  };
}

/** Hoje no relógio do navegador, como AAAA-MM-DD. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
