"use client";

import { useState } from "react";
import { Ban, CircleCheck, Pencil, Plus } from "lucide-react";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import Button from "../ui/Button";
import Segmented from "../ui/Segmented";
import StatusChip from "../ui/StatusChip";
import { cx } from "../ui/cx";
import ExpenseActionDialog, { type ExpenseAction } from "./ExpenseActionDialog";
import ExpenseSheet from "./ExpenseSheet";
import { EXPENSE_CATEGORY_LABELS, EXPENSE_STATUS, type Expense, type ExpenseStatus } from "./expenses-data";
import { brl, formatDay, type Season } from "./financeiro-data";

type Filter = ExpenseStatus | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "open", label: "A pagar" },
  { value: "overdue", label: "Vencidas" },
  { value: "paid", label: "Pagas" },
  { value: "voided", label: "Anuladas" },
];

const thClass = "sticky top-0 z-[1] bg-surface py-2 pr-3 text-left text-xs font-medium text-fg-3";
const wideOnly = "max-[899px]:hidden";

interface ExpensesPanelProps {
  season: Season;
  seasons: Season[];
  /** Avisa a tela para recalcular o resumo depois de uma mudança. */
  onChanged: () => void;
}

export default function ExpensesPanel({ season, seasons, onChanged }: ExpensesPanelProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<{ open: boolean; expense: Expense | null }>({ open: false, expense: null });
  const [action, setAction] = useState<ExpenseAction | null>(null);
  const url = `/api/expenses?seasonId=${season.id}${filter === "all" ? "" : `&status=${filter}`}`;
  const expenses = useCachedFetch<Expense[]>(url, { cacheKey: `financeiro:${url}` });

  const changed = () => { expenses.refetch(); onChanged(); };

  return (
    <section aria-label="Despesas" className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
          <h2 className="m-0 text-[15px] font-semibold">Despesas</h2>
          <div className="max-w-full overflow-x-auto">
            <Segmented label="Situação das despesas" value={filter} onChange={setFilter} options={FILTERS} />
          </div>
        </div>
        <Button variant="primary" onClick={() => setSheet({ open: true, expense: null })}>
          <Plus aria-hidden="true" />Nova despesa
        </Button>
      </div>

      {expenses.error && !expenses.data ? (
        <div role="alert" className="flex items-center gap-3 rounded-block bg-danger-bg px-4 py-3 text-[13px] text-danger">
          Não foi possível carregar as despesas.
          <Button size="sm" variant="outline" onClick={expenses.refetch}>Tentar de novo</Button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full border-collapse" aria-label="Despesas da temporada" aria-busy={expenses.loading}>
            <thead>
              <tr>
                <th scope="col" className={thClass}>Vencimento</th>
                <th scope="col" className={thClass}>Fornecedor</th>
                <th scope="col" className={cx(thClass, wideOnly)}>Categoria</th>
                <th scope="col" className={cx(thClass, "text-right")}>Total</th>
                <th scope="col" className={thClass}>Situação</th>
                <th scope="col" className={thClass}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {expenses.loading && !expenses.data && <tr><td colSpan={6} className="py-6 text-fg-3">Carregando…</td></tr>}
              {expenses.data && expenses.data.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-fg-3">{filter === "all" ? "Nenhuma despesa lançada nesta temporada." : "Nenhuma despesa nessa situação."}</td></tr>
              )}
              {expenses.data?.map((expense) => {
                const status = EXPENSE_STATUS[expense.status];
                const voided = expense.status === "voided";
                return (
                  <tr key={expense.id} className={cx("border-t border-rule align-middle", voided && "text-fg-3")}>
                    <td className="py-2.5 pr-3 font-mono text-[13px] whitespace-nowrap">{formatDay(expense.dueDate)}</td>
                    <td className="py-2.5 pr-3">
                      <span className="flex flex-col">
                        <span className={cx("font-medium", voided && "line-through")}>{expense.supplier}</span>
                        {expense.description && <span className="text-xs text-fg-3">{expense.description}</span>}
                      </span>
                    </td>
                    <td className={cx("py-2.5 pr-3 text-[13px] text-fg-2", wideOnly)}>{EXPENSE_CATEGORY_LABELS[expense.category]}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[13px] whitespace-nowrap">{brl(expense.amount)}</td>
                    <td className="py-2.5 pr-3">
                      <span className="flex flex-col items-start gap-0.5">
                        <StatusChip tone={status.tone}>{status.label}</StatusChip>
                        {expense.paidOn && !voided && <span className="font-mono text-xs text-fg-3">em {formatDay(expense.paidOn)}</span>}
                        {voided && expense.voidReason && <span className="text-xs text-fg-3">{expense.voidReason}</span>}
                      </span>
                    </td>
                    <td className="py-2.5">
                      <span className="flex justify-end gap-1">
                        {(expense.status === "open" || expense.status === "overdue") && (
                          <Button size="sm" variant="ghost" aria-label={`Marcar como paga a despesa de ${expense.supplier}`} onClick={() => setAction({ kind: "pay", expense })}>
                            <CircleCheck aria-hidden="true" /><span className="max-[1279px]:hidden">Paga</span>
                          </Button>
                        )}
                        {!voided && (
                          <Button size="sm" variant="ghost" aria-label={`Editar a despesa de ${expense.supplier}`} onClick={() => setSheet({ open: true, expense })}>
                            <Pencil aria-hidden="true" /><span className="max-[1279px]:hidden">Editar</span>
                          </Button>
                        )}
                        {!voided && (
                          <Button size="sm" variant="ghost" aria-label={`Anular a despesa de ${expense.supplier}`} onClick={() => setAction({ kind: "void", expense })}>
                            <Ban aria-hidden="true" /><span className="max-[1279px]:hidden">Anular</span>
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ExpenseActionDialog action={action} onClose={() => setAction(null)} onDone={changed} />
      <ExpenseSheet
        open={sheet.open}
        expense={sheet.expense}
        seasons={seasons}
        seasonId={season.id}
        onOpenChange={(open) => setSheet((prev) => ({ ...prev, open }))}
        onSaved={changed}
      />
    </section>
  );
}
