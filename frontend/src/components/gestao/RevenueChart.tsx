"use client";

import { useState, type FormEvent } from "react";
import api from "../../services/api";
import { cx } from "../ui/cx";
import { chartScale, formatTick, formatWholeCurrency, monthName, monthShort, type ManagementMonth } from "./gestao-data";

const DAY_LABELS = new Set([1, 8, 15, 22, 29]);

/** Meta do mês na legenda: mostra o valor diário e abre um campo para gravar, trocar ou remover. */
function GoalControl({ month, goal, onSaved }: { month: string; goal: ManagementMonth["goal"]; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (amount: number | null) => {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/management/goals/${month}`, { amount });
      setEditing(false);
      onSaved();
    } catch {
      setError("Não foi possível gravar a meta.");
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Digite um valor maior que zero.");
      return;
    }
    void save(amount);
  };

  if (editing) {
    return (
      <form onSubmit={submit} className="inline-flex flex-wrap items-center gap-1.5">
        <label htmlFor="meta-mes" className="text-fg-3">Meta de {monthName(month).split(" de ")[0]} R$</label>
        <input
          id="meta-mes"
          autoFocus
          inputMode="decimal"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-7 w-24 rounded-bar border border-border px-2 font-mono text-xs text-fg"
        />
        <button type="submit" disabled={saving} className="h-7 rounded-bar bg-accent px-2 font-medium text-on-dark disabled:opacity-60">Gravar</button>
        {goal && <button type="button" disabled={saving} onClick={() => void save(null)} className="h-7 px-1 text-fg-3 underline underline-offset-4">Remover</button>}
        <button type="button" onClick={() => { setEditing(false); setError(null); }} className="h-7 px-1 text-fg-3">Cancelar</button>
        {error && <span role="alert" className="text-danger">{error}</span>}
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => { setValue(goal ? String(goal.amount).replace(".", ",") : ""); setEditing(true); }}
      className="inline-flex items-center gap-1.5 hover:text-fg"
      title={goal ? `Meta do mês: ${formatWholeCurrency(goal.amount)}. Clique para trocar.` : "Definir a meta de receita do mês"}
    >
      {goal ? (
        <><span aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-warn" />Meta {formatWholeCurrency(goal.daily)}</>
      ) : (
        <span className="underline underline-offset-4">Definir meta</span>
      )}
    </button>
  );
}

/** Receita das noites de cada dia: realizado até hoje, já reservado depois, ano anterior e meta diária. */
export default function RevenueChart({ data, onGoalSaved }: { data: ManagementMonth; onGoalSaved: () => void }) {
  const highest = Math.max(
    ...data.days.map((day) => Math.max(day.revenue, day.previousYearRevenue ?? 0)),
    data.goal?.daily ?? 0
  );
  const scale = chartScale(highest);
  const percent = (value: number) => `${Math.min(100, (value / scale.max) * 100)}%`;
  const hasBooked = data.days.some((day) => !day.realized && day.revenue > 0);
  const realizedDays = data.days.filter((day) => day.realized);
  const realizedAverage = realizedDays.length > 0 ? realizedDays.reduce((sum, day) => sum + day.revenue, 0) / realizedDays.length : 0;
  const lastYearLabel = data.previousYear ? monthShort(data.previousYear.month, data.month).replace(/^./, (c) => c.toUpperCase()) : null;
  const summary = [
    `Receita diária de ${monthName(data.month)}`,
    realizedDays.length > 0 ? `média de ${formatWholeCurrency(realizedAverage)} nos dias realizados` : null,
    data.goal ? `meta de ${formatWholeCurrency(data.goal.daily)} por dia` : null,
  ].filter(Boolean).join(", ");

  return (
    <section aria-labelledby="receita-dia" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="receita-dia" className="m-0 text-[15px] font-semibold">Receita por dia</h2>
        <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-fg-3">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-accent" />Realizado</span>
          {hasBooked && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-accent-200" />Já reservado</span>}
          {lastYearLabel && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-2.5 bg-fg opacity-45" />{lastYearLabel}</span>}
          <GoalControl month={data.month} goal={data.goal} onSaved={onGoalSaved} />
        </span>
      </div>

      <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2 gap-y-1.5">
        <div aria-hidden="true" className="relative h-[180px] font-mono text-[11px] text-fg-3">
          {scale.ticks.map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${(index / 3) * 100}%` }}>{formatTick(tick)}</span>
          ))}
        </div>
        <div role="img" aria-label={summary} className="relative h-[180px] border-b border-[#D6D8D4]">
          {[0, 1, 2].map((line) => (
            <span key={line} aria-hidden="true" className="absolute inset-x-0 border-t border-muted" style={{ top: `${(line / 3) * 100}%` }} />
          ))}
          <div className="absolute inset-0 grid items-end gap-[3px]" style={{ gridTemplateColumns: `repeat(${data.days.length}, minmax(0, 1fr))` }}>
            {data.days.map((day) => (
              <div
                key={day.date}
                className="relative flex h-full items-end"
                title={`${Number(day.date.slice(8, 10))} · ${formatWholeCurrency(day.revenue)}${day.realized ? "" : " já reservado"}${day.previousYearRevenue !== null ? ` · ${lastYearLabel}: ${formatWholeCurrency(day.previousYearRevenue)}` : ""}`}
              >
                <div className={cx("w-full rounded-t-[2px]", day.realized ? "bg-accent" : "bg-accent-200")} style={{ height: percent(day.revenue) }} />
                {day.previousYearRevenue !== null && (
                  <span aria-hidden="true" className="absolute -inset-x-px h-0.5 bg-fg opacity-45" style={{ bottom: percent(day.previousYearRevenue) }} />
                )}
              </div>
            ))}
          </div>
          {data.goal && (
            <span aria-hidden="true" className="absolute inset-x-0 border-t-[1.5px] border-dashed border-warn" style={{ bottom: percent(data.goal.daily) }} />
          )}
        </div>
        <span />
        <div aria-hidden="true" className="grid gap-[3px] font-mono text-[11px] text-fg-3" style={{ gridTemplateColumns: `repeat(${data.days.length}, minmax(0, 1fr))` }}>
          {data.days.map((day) => {
            const number = Number(day.date.slice(8, 10));
            return <span key={day.date} className="whitespace-nowrap">{DAY_LABELS.has(number) ? number : ""}</span>;
          })}
        </div>
      </div>
    </section>
  );
}
