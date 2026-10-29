"use client";

import { useState, type FormEvent } from "react";
import api from "../../services/api";
import { cx } from "../ui/cx";
import {
  chartScale,
  chartTitle,
  formatTick,
  formatWholeCurrency,
  groupAxisLabel,
  groupTitle,
  monthShort,
  monthName,
  wholeMonthOf,
  type ManagementPeriod,
} from "./gestao-data";

/** Meta do mês na legenda: mostra a meta de cada barra e abre um campo para gravar, trocar ou remover. */
function GoalControl({ month, goal, perBar, onSaved }: { month: string; goal: number | null; perBar: number | null; onSaved: () => void }) {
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
      onClick={() => { setValue(goal ? String(goal).replace(".", ",") : ""); setEditing(true); }}
      className="inline-flex items-center gap-1.5 hover:text-fg"
      title={goal ? `Meta do mês: ${formatWholeCurrency(goal)}. Clique para trocar.` : "Definir a meta de receita do mês"}
    >
      {goal ? (
        <><span aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-warn" />Meta {formatWholeCurrency(perBar ?? goal)}</>
      ) : (
        <span className="underline underline-offset-4">Definir meta</span>
      )}
    </button>
  );
}

/**
 * Receita das noites por grupo (dia, semana ou mês): realizado até hoje empilhado com o já reservado,
 * referência do ano anterior e meta (uma linha quando todos os grupos têm a mesma meta; traços quando variam).
 */
export default function RevenueChart({ data, onGoalSaved }: { data: ManagementPeriod; onGoalSaved: () => void }) {
  const groups = data.groups;
  const highest = Math.max(...groups.map((group) => Math.max(group.realized + group.booked, group.previousYearRevenue ?? 0, group.goal ?? 0)), 0);
  const scale = chartScale(highest);
  const percent = (value: number) => `${Math.min(100, (value / scale.max) * 100)}%`;
  const hasBooked = groups.some((group) => group.booked > 0);
  const goals = groups.map((group) => group.goal).filter((goal): goal is number => goal !== null);
  const uniformGoal = goals.length === groups.length && goals.length > 0 && goals.every((goal) => Math.abs(goal - goals[0]) < 0.01) ? goals[0] : null;
  const monthAligned = wholeMonthOf(data.from, data.to) !== null;
  const lastYearLabel = data.previousYear
    ? (wholeMonthOf(data.previousYear.from, data.previousYear.to) ? monthShort(data.previousYear.from.slice(0, 7), data.from.slice(0, 7)) : data.previousYear.from.slice(0, 4)).replace(/^./, (c) => c.toUpperCase())
    : null;
  const title = chartTitle(data.granularity);
  const total = groups.reduce((sum, group) => sum + group.realized + group.booked, 0);
  const summary = [
    `${title}, ${groups.length} barras`,
    `total de ${formatWholeCurrency(total)}`,
    data.goal !== null ? `meta de ${formatWholeCurrency(data.goal)} no período` : null,
  ].filter(Boolean).join(", ");
  const columns = { gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` };
  const gap = groups.length > 62 ? "gap-px" : "gap-[3px]";

  return (
    <section aria-labelledby="receita-periodo" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="receita-periodo" className="m-0 text-[15px] font-semibold">{title}</h2>
        <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-fg-3">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-accent" />Realizado</span>
          {hasBooked && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[2px] bg-accent-200" />Já reservado</span>}
          {lastYearLabel && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-2.5 bg-fg opacity-45" />{lastYearLabel}</span>}
          {data.goalMonth ? (
            <GoalControl month={data.goalMonth} goal={data.monthlyGoal} perBar={uniformGoal} onSaved={onGoalSaved} />
          ) : (
            data.goal !== null && (
              <span className="inline-flex items-center gap-1.5" title={`Soma da meta diária de cada mês do período`}>
                <span aria-hidden="true" className="w-3 border-t-[1.5px] border-dashed border-warn" />Meta {formatWholeCurrency(uniformGoal ?? data.goal)}{uniformGoal === null ? " no período" : ""}
              </span>
            )
          )}
        </span>
      </div>

      <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-2 gap-y-1.5">
        <div aria-hidden="true" className="relative h-[180px] font-mono text-[11px] text-fg-3">
          {scale.ticks.map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(index / 3) * 100}%` }}>{formatTick(tick)}</span>
          ))}
        </div>
        <div role="img" aria-label={summary} className="relative h-[180px] border-b border-[#D6D8D4]">
          {[0, 1, 2].map((line) => (
            <span key={line} aria-hidden="true" className="absolute inset-x-0 border-t border-muted" style={{ top: `${(line / 3) * 100}%` }} />
          ))}
          <div className={cx("absolute inset-0 grid items-end", gap)} style={columns}>
            {groups.map((group) => (
              <div
                key={group.start}
                className="relative flex h-full flex-col justify-end"
                title={`${groupTitle(group, data.granularity)} · ${formatWholeCurrency(group.realized + group.booked)}${group.booked > 0 ? ` (${formatWholeCurrency(group.booked)} já reservado)` : ""}${group.previousYearRevenue !== null ? ` · ${lastYearLabel}: ${formatWholeCurrency(group.previousYearRevenue)}` : ""}${group.goal !== null ? ` · meta ${formatWholeCurrency(group.goal)}` : ""}`}
              >
                <div className="w-full rounded-t-[2px] bg-accent-200" style={{ height: percent(group.booked) }} />
                <div className={cx("w-full bg-accent", group.booked === 0 && "rounded-t-[2px]")} style={{ height: percent(group.realized) }} />
                {group.previousYearRevenue !== null && (
                  <span aria-hidden="true" className="absolute -inset-x-px h-0.5 bg-fg opacity-45" style={{ bottom: percent(group.previousYearRevenue) }} />
                )}
                {uniformGoal === null && group.goal !== null && (
                  <span aria-hidden="true" className="absolute inset-x-0 border-t-[1.5px] border-dashed border-warn" style={{ bottom: percent(group.goal) }} />
                )}
              </div>
            ))}
          </div>
          {uniformGoal !== null && (
            <span aria-hidden="true" className="absolute inset-x-0 border-t-[1.5px] border-dashed border-warn" style={{ bottom: percent(uniformGoal) }} />
          )}
        </div>
        <span />
        <div aria-hidden="true" className={cx("grid font-mono text-[11px] text-fg-3", gap)} style={columns}>
          {groups.map((group, index) => (
            <span key={group.start} className="overflow-visible whitespace-nowrap">{groupAxisLabel(group, data.granularity, index, monthAligned)}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
