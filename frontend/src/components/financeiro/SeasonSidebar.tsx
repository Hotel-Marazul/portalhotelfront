"use client";

import { EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from "./expenses-data";
import { brl, categoryBars, formatDay, type FinanceSummary } from "./financeiro-data";
import { cx } from "../ui/cx";

// Coluna da direita: para onde foi o dinheiro e o que vence a seguir.
export default function SeasonSidebar({ summary }: { summary: FinanceSummary | null }) {
  const expenses = summary?.expenses;
  const bars = categoryBars(expenses?.byCategory ?? []);
  return (
    <aside className="flex min-h-0 flex-col gap-6 min-[1200px]:w-[340px] min-[1200px]:shrink-0">
      <section aria-labelledby="fin-categorias" className="flex flex-col gap-3">
        <h2 id="fin-categorias" className="m-0 text-[15px] font-semibold">Despesas por categoria</h2>
        {!expenses ? <p className="m-0 text-fg-3">Carregando…</p> : bars.length === 0 ? (
          <p className="m-0 text-fg-3">Nenhuma despesa lançada.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {bars.map((bar) => (
              <li key={bar.category} className="flex flex-col gap-1">
                <span className="flex justify-between gap-3 text-[13px]">
                  <span>{EXPENSE_CATEGORY_LABELS[bar.category as ExpenseCategory] ?? bar.category}</span>
                  <span className="font-mono text-fg-2">{brl(bar.total)}</span>
                </span>
                <span aria-hidden="true" className="block h-1.5 rounded-full bg-muted">
                  <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${bar.width}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="fin-vencimentos" className="flex min-h-0 flex-col gap-3">
        <h2 id="fin-vencimentos" className="m-0 text-[15px] font-semibold">Próximos vencimentos</h2>
        {!expenses ? <p className="m-0 text-fg-3">Carregando…</p> : expenses.upcoming.length === 0 ? (
          <p className="m-0 text-fg-3">Nada a pagar.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {expenses.upcoming.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 border-t border-rule py-2 text-[13px] first:border-t-0">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{item.supplier}</span>
                  <span className={cx("font-mono text-xs", item.overdue ? "text-danger" : "text-fg-3")}>
                    {item.overdue ? "venceu " : "vence "}{formatDay(item.dueDate)}
                  </span>
                </span>
                <span className="font-mono text-fg-2">{brl(item.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
